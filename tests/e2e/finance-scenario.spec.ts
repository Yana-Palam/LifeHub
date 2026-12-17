// E2E фінансів (roadmap день 26; AC-F1…F3, BR-2, PRODUCT §10.2, USER_FLOWS §1–§3): рахунки → дохід →
// витрата → переказ → баланси рахунків, загальний баланс і підсумки місяця на Dashboard та в історії.
// Головне, чого не перевіряють інші e2e: переказ змінює баланси двох рахунків, але не загальний
// баланс, не доходи й не витрати (BR-2). Desktop і 375 px.
// База спільна для обох проєктів і інших тестів: назви містять назву проєкту, показники Dashboard
// перевіряються як різниця до/після, а свої рахунки, категорії й операції сценарій прибирає в
// afterEach окремим процесом — також коли тест упав посередині.
import { execFileSync } from "node:child_process";
import path from "node:path";

import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { formatUah } from "../../src/shared/money/format";
import type { Kopecks } from "../../src/shared/money/kopecks";
import { getTestDatabaseUrl } from "../integration/test-database-url";

import { e2eCredentials } from "./credentials";

/** Та сама назва змінної, що й у cleanup-finance-scenario.ts. */
const E2E_CLEANUP_ENV = "LIFEHUB_E2E_CLEANUP";

function scenarioNames(testInfo: TestInfo) {
  const project = testInfo.project.name;
  return {
    card: `Сценарій-картка ${project}`,
    cash: `Сценарій-готівка ${project}`,
    salary: `Сценарій-зарплата ${project}`,
    groceries: `Сценарій-продукти ${project}`,
    transfer: `Сценарій-переказ ${project}`,
  };
}

async function login(page: Page) {
  const { email, password } = e2eCredentials();
  await page.goto("/login?from=%2Ffinance%2Faccounts");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/finance\/accounts$/);
}

/** Клік, що відкриває діалог, з повтором (кнопка може бути ще не гідратована). */
async function openDialog(page: Page, button: Locator, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await button.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return dialog;
}

/** Сума з нерозривними пробілами, як її форматує formatUah. */
function amount(text: string): RegExp {
  return new RegExp(text.replace(/ /g, "\\s"));
}

/** «−1 234,56 ₴» → −123456 копійок (лише для тесту: цифри без крапок і ком). */
function parseShown(text: string): number {
  const digits = Number.parseInt(text.replace(/\D/g, ""), 10);
  return /^[−-]/.test(text.trim()) ? -digits : digits;
}

/** Показники Dashboard у копійках; витрата — додатною сумою. */
async function readDashboard(page: Page) {
  await page.goto("/");
  const total = page.getByTestId("dashboard-total-balance");
  await expect(total).toBeVisible();
  return {
    total: parseShown(await total.innerText()),
    income: parseShown(await page.getByTestId("dashboard-month-income").innerText()),
    expense: -parseShown(await page.getByTestId("dashboard-month-expense").innerText()),
  };
}

/** Текст картки підсумку так, як його показує застосунок (знак — лише для ненульових сум). */
function shown(value: number, sign: "+" | "−"): string {
  if (value === 0) return formatUah(0 as Kopecks);
  return `${sign}${formatUah(value as Kopecks)}`;
}

/** Київські дата й час зараз (той самий годинник, що й у сервера `next dev` на цій машині). */
function kyivNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Kyiv",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value]),
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const secondsToMidnight =
    24 * 3600 - (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    lastDayOfMonth: day === lastDay,
    secondsToMidnight,
  };
}

/**
 * Межа місяця: підсумки Dashboard рахуються за поточний місяць, тож сценарій, що перетнув би
 * північ останнього дня місяця, порівнював би різні місяці. Ближче ніж за 3 хв до неї чекаємо
 * початку нового місяця. Межа доби всередині місяця не заважає: дати операцій задаються явно.
 */
async function avoidMonthBoundary(page: Page) {
  const now = kyivNow();
  if (!now.lastDayOfMonth || now.secondsToMidnight > 180) return now.date;
  const waitMs = (now.secondsToMidnight + 5) * 1000;
  test.setTimeout(test.info().timeout + waitMs);
  await page.waitForTimeout(waitMs);
  return kyivNow().date;
}

async function createAccount(page: Page, name: string, opening: string, kind: string) {
  await page.goto("/finance/accounts");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByRole("radio", { name: kind }).click();
  await dialog.getByLabel("Початковий баланс").fill(opening);
  await dialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function createCategory(page: Page, name: string, kind: "Витрата" | "Дохід") {
  await page.goto(kind === "Дохід" ? "/finance/categories?kind=income" : "/finance/categories");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати категорію" }).first(),
    "Нова категорія",
  );
  await dialog.getByLabel("Назва").fill(name);
  await expect(dialog.getByRole("radio", { name: kind })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(page.getByText(`Категорію «${name}» створено`)).toBeVisible();
  await expect(dialog).toBeHidden();
}

/** «+ Операція» на Dashboard — панель «Нова операція» з формою. */
async function openNewOperation(page: Page): Promise<Locator> {
  await page.goto("/");
  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: "Операція", exact: true }),
    "Нова операція",
  );
  await expect(sheet.getByLabel("Сума")).toBeVisible();
  return sheet;
}

/** Баланси рахунків сценарію в списку рахунків (баланс на сьогодні, PRODUCT §10.2). */
async function expectBalances(page: Page, balances: Record<string, string>) {
  await page.goto("/finance/accounts");
  for (const [name, value] of Object.entries(balances)) {
    // Уся мітка рядка, а не підрядок: «500,00 ₴» не має збігатися з «3 500,00 ₴».
    await expect(page.getByRole("button", { name: new RegExp(`^${name},`) })).toHaveAccessibleName(
      new RegExp(`^${name}, [^,]+, баланс ${amount(value).source}\\. Змінити$`),
    );
  }
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test.afterEach(async ({}, testInfo) => {
  const names = scenarioNames(testInfo);
  // Prisma Client — ESM, тож прибирає окремий процес через tsx (як global-setup.ts).
  const tsxCli = require.resolve("tsx/cli");
  execFileSync(process.execPath, [tsxCli, path.join(__dirname, "cleanup-finance-scenario.ts")], {
    env: {
      ...process.env,
      DATABASE_URL: getTestDatabaseUrl(),
      [E2E_CLEANUP_ENV]: JSON.stringify({
        accounts: [names.card, names.cash],
        categories: [names.salary, names.groceries],
      }),
    },
    stdio: "inherit",
  });
});

test("фінанси: рахунки → дохід → витрата → переказ → баланси й підсумки", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { card, cash, salary, groceries, transfer } = scenarioNames(testInfo);
  // Дата всіх операцій — сьогодні за Києвом, задається явно (не залежить від півночі).
  const today = await avoidMonthBoundary(page);

  const before = await readDashboard(page);

  // 1. Рахунки: картка 10 000 ₴ і готівка 500 ₴ — загальний баланс +10 500 ₴, місяць без змін.
  await createAccount(page, card, "10000", "Банківський");
  await createAccount(page, cash, "500", "Готівка");
  await createCategory(page, salary, "Дохід");
  await createCategory(page, groceries, "Витрата");
  await expectBalances(page, { [card]: "10 000,00 ₴", [cash]: "500,00 ₴" });
  expect(await readDashboard(page)).toEqual({ ...before, total: before.total + 10_500_00 });

  // 2. Дохід 2 500,50 ₴ на картку.
  let sheet = await openNewOperation(page);
  await sheet.getByRole("radio", { name: "Дохід" }).click();
  await sheet.getByLabel("Сума").fill("2500.50");
  await sheet.getByRole("button", { name: salary, exact: true }).click();
  await sheet.getByRole("button", { name: card, exact: true }).click();
  await sheet.getByLabel("Дата").fill(today);
  await sheet.getByRole("button", { name: "Зберегти дохід" }).click();
  await expect(page.getByText(amount("Дохід 2 500,50 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();
  await expectBalances(page, { [card]: "12 500,50 ₴", [cash]: "500,00 ₴" });
  expect(await readDashboard(page)).toEqual({
    total: before.total + 13_000_50,
    income: before.income + 2_500_50,
    expense: before.expense,
  });

  // 3. Витрата 1 234,56 ₴ з картки.
  sheet = await openNewOperation(page);
  await expect(sheet.getByRole("radio", { name: "Витрата" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await sheet.getByLabel("Сума").fill("1234.56");
  await sheet.getByRole("button", { name: groceries, exact: true }).click();
  await sheet.getByRole("button", { name: card, exact: true }).click();
  await sheet.getByLabel("Дата").fill(today);
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 1 234,56 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();
  await expectBalances(page, { [card]: "11 265,94 ₴", [cash]: "500,00 ₴" });
  const afterExpense = await readDashboard(page);
  expect(afterExpense).toEqual({
    total: before.total + 11_765_94,
    income: before.income + 2_500_50,
    expense: before.expense + 1_234_56,
  });

  // 4. Переказ 3 000 ₴ з картки на готівку: баланси двох рахунків змінюються, а загальний
  // баланс, доходи й витрати місяця — ні (BR-2).
  sheet = await openNewOperation(page);
  await sheet.getByRole("radio", { name: "Переказ" }).click();
  await sheet.getByLabel("Сума").fill("3000");
  await sheet
    .getByRole("group", { name: "Рахунки «Звідки»" })
    .getByRole("button", { name: card, exact: true })
    .click();
  await sheet
    .getByRole("group", { name: "Рахунки «Куди»" })
    .getByRole("button", { name: cash, exact: true })
    .click();
  await sheet.getByLabel("Дата").fill(today);
  await sheet.getByLabel("Опис").fill(transfer);
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(page.getByText(amount("Переказ 3 000,00 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();
  await expectBalances(page, { [card]: "8 265,94 ₴", [cash]: "3 500,00 ₴" });
  expect(await readDashboard(page)).toEqual(afterExpense);

  // 5. Історія за місяць (посилання з Dashboard) — ті самі доходи й витрати, що й на Dashboard.
  await page.getByRole("link", { name: /^Операції за / }).click();
  await expect(page).toHaveURL(/\/finance\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);
  const monthUrl = page.url();
  const summary = page.getByRole("region", { name: "Підсумок за фільтрами" });
  await expect(summary).toContainText(shown(afterExpense.income, "+"));
  await expect(summary).toContainText(shown(afterExpense.expense, "−"));
  const transferRow = page.getByRole("listitem").filter({ hasText: transfer });
  await expect(transferRow).toContainText(`Переказ · ${card} → ${cash}`);

  // Фільтр за рахунком: картка — лише її дохід і витрата; готівка — переказ видно, але доходів і
  // витрат у неї немає (переказ не потрапляє в підсумки, BR-2). Кожен фільтр — з нової сторінки.
  for (const [account, income, expense] of [
    [card, shown(2_500_50, "+"), shown(1_234_56, "−")],
    [cash, shown(0, "+"), shown(0, "−")],
  ] as const) {
    await page.goto(monthUrl);
    const picker = await openDialog(
      page,
      page
        .getByRole("group", { name: "Фільтри операцій" })
        .getByRole("button", { name: /^Рахунок:/ }),
      "Рахунок",
    );
    await picker.getByRole("button", { name: account, exact: true }).click();
    await expect(page).toHaveURL(/[?&]account=[0-9a-f-]{36}/);
    await expect(
      page
        .getByRole("group", { name: "Фільтри операцій" })
        .getByRole("button", { name: /^Рахунок:/ }),
    ).toHaveAccessibleName(`Рахунок: ${account}`);
    await expect(transferRow).toBeVisible();
    // Точний текст суми картки: «0,00 ₴» не має збігатися з «+3 000,00 ₴» (переказ у доходах).
    const cards = summary.locator("> div");
    await expect(cards.filter({ hasText: "Доходи" }).locator("span").last()).toHaveText(income);
    await expect(cards.filter({ hasText: "Витрати" }).locator("span").last()).toHaveText(expense);
  }
});
