// Dashboard v1 (roadmap день 23; DSH-1, DSH-2, BR-2, USER_FLOWS §1–§2): «+ Операція» на головній,
// загальний баланс і доходи/витрати місяця змінюються рівно на внесені суми й збігаються з
// історією за місяць. Desktop і 375 px. База спільна для обох проєктів і інших тестів, тому
// перевіряються зміни показників, а не абсолютні значення; свої дані тест прибирає наприкінці.
import { expect, test, type Locator, type Page } from "@playwright/test";

import { formatUah } from "../../src/shared/money/format";
import type { Kopecks } from "../../src/shared/money/kopecks";

import { e2eCredentials } from "./credentials";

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

/** Показники Dashboard; витрата показується зі знаком «−», тут — додатною сумою. */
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

/** Текст плитки так, як його показує Dashboard (знак — лише для ненульових сум). */
function shown(value: number, sign: "+" | "−"): string {
  if (value === 0) return formatUah(0 as Kopecks);
  return `${sign}${formatUah(value as Kopecks)}`;
}

async function createCategory(page: Page, name: string, kind: "Витрата" | "Дохід") {
  await page.goto(kind === "Дохід" ? "/finance/categories?kind=income" : "/finance/categories");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати категорію" }).first(),
    "Нова категорія",
  );
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(page.getByText(`Категорію «${name}» створено`)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("dashboard: баланс і підсумки місяця після операцій з «+ Операція» збігаються з історією", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const account = `Головна ${project}`;
  const groceries = `Головна-витрата ${project}`;
  const bonus = `Головна-дохід ${project}`;

  const before = await readDashboard(page);
  await expect(page.getByRole("heading", { level: 1, name: "Головна" })).toBeVisible();

  // Новий рахунок з початковим балансом 1 000 ₴ — загальний баланс +1 000 ₴, місяць без змін.
  await page.goto("/finance/accounts");
  const accountDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await accountDialog.getByLabel("Назва").fill(account);
  await accountDialog.getByLabel("Початковий баланс").fill("1000");
  await accountDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${account}» створено`)).toBeVisible();
  await createCategory(page, groceries, "Витрата");
  await createCategory(page, bonus, "Дохід");

  const withAccount = await readDashboard(page);
  expect(withAccount).toEqual({ ...before, total: before.total + 1_000_00 });

  // «+ Операція» на Dashboard — та сама панель «Нова операція»: витрата 250,50 ₴.
  const addButton = page.getByRole("button", { name: "Операція", exact: true });
  let sheet = await openDialog(page, addButton, "Нова операція");
  await expect(sheet.getByLabel("Сума")).toBeVisible();
  await sheet.getByLabel("Сума").fill("250.5");
  await sheet.getByRole("button", { name: groceries, exact: true }).click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 250,50 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/$/);

  // Сторінка оновлюється після збереження без переходу (revalidatePath «/»).
  const totalAfterExpense = withAccount.total - 250_50;
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    formatUah(totalAfterExpense as Kopecks),
  );
  await expect(page.getByTestId("dashboard-month-expense")).toHaveText(
    shown(before.expense + 250_50, "−"),
  );

  // Дохід 100 ₴ на той самий рахунок.
  sheet = await openDialog(page, addButton, "Нова операція");
  await sheet.getByRole("radio", { name: "Дохід" }).click();
  await sheet.getByLabel("Сума").fill("100");
  await sheet.getByRole("button", { name: bonus, exact: true }).click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByRole("button", { name: "Зберегти дохід" }).click();
  await expect(page.getByText(amount("Дохід 100,00 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  const after = await readDashboard(page);
  expect(after).toEqual({
    total: before.total + 1_000_00 - 250_50 + 100_00,
    income: before.income + 100_00,
    expense: before.expense + 250_50,
  });

  // «Операції за <місяць>» — історія з тим самим періодом показує ті самі доходи й витрати.
  await page.getByRole("link", { name: /^Операції за / }).click();
  await expect(page).toHaveURL(/\/finance\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);
  const summary = page.getByRole("region", { name: "Підсумок за фільтрами" });
  await expect(summary).toContainText(shown(after.income, "+"));
  await expect(summary).toContainText(shown(after.expense, "−"));

  // Прибрати за собою: операції, рахунок і категорії (база спільна для всіх e2e).
  for (const [kind, label] of [
    ["Витрата", "витрату 250,50 ₴"],
    ["Дохід", "дохід 100,00 ₴"],
  ] as const) {
    const edit = await openDialog(
      page,
      page.getByRole("button", { name: new RegExp(`^${kind} .*${account}`) }),
      "Редагування операції",
    );
    await edit.getByRole("button", { name: "Видалити", exact: true }).click();
    const confirm = page.getByRole("alertdialog", { name: amount(`Видалити ${label}[?]`) });
    await confirm.getByRole("button", { name: "Видалити", exact: true }).click();
    await expect(edit).toBeHidden();
  }
  await expect(page.getByRole("button", { name: new RegExp(account) })).toHaveCount(0);

  await page.goto("/finance/accounts");
  await page.getByRole("button", { name: new RegExp(`^${account},`) }).click();
  const editAccount = page.getByRole("dialog", { name: "Рахунок" });
  await editAccount.getByRole("button", { name: "Видалити" }).click();
  const deleteAccount = page.getByRole("alertdialog", { name: `Видалити рахунок «${account}»?` });
  await deleteAccount.getByRole("button", { name: "Видалити" }).click();
  await expect(deleteAccount).toBeHidden();

  for (const [name, path] of [
    [groceries, "/finance/categories"],
    [bonus, "/finance/categories?kind=income"],
  ] as const) {
    await page.goto(path);
    await page.getByRole("button", { name: new RegExp(`^${name}[,.]`) }).click();
    const editCategory = page.getByRole("dialog", { name: "Категорія" });
    await editCategory.getByRole("button", { name: "Видалити" }).click();
    const deleteCategory = page.getByRole("alertdialog", { name: `Видалити категорію «${name}»?` });
    await deleteCategory.getByRole("button", { name: "Видалити" }).click();
    await expect(deleteCategory).toBeHidden();
  }

  // Після прибирання Dashboard повертається до початкових показників.
  expect(await readDashboard(page)).toEqual(before);
});

test("dashboard: витрата в підкатегорії показується під батьківською категорією (день 24)", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const account = `Кільце ${project}`;
  const parent = `Кільце-батько ${project}`;
  const child = `Кільце-під ${project}`;
  // Велика сума — категорія гарантовано в топ-4, навіть якщо в базі є чужі витрати місяця.
  const big = 9_000_000_00;

  await page.goto("/finance/accounts");
  const accountDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await accountDialog.getByLabel("Назва").fill(account);
  await accountDialog.getByLabel("Початковий баланс").fill("0");
  await accountDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${account}» створено`)).toBeVisible();
  await createCategory(page, parent, "Витрата");
  // Шторка першої категорії має закритися, інакше на телефоні відкриється друга поверх неї.
  await expect(page.getByRole("dialog", { name: "Нова категорія" })).toBeHidden();
  const childDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати категорію" }).first(),
    "Нова категорія",
  );
  await childDialog.getByLabel("Назва").fill(child);
  await childDialog.getByLabel("Батьківська категорія").selectOption({ label: parent });
  await childDialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(page.getByText(`Категорію «${child}» створено`)).toBeVisible();

  await page.goto("/");
  const card = page.getByRole("region", { name: "Витрати за категоріями" });
  await expect(card).toBeVisible();

  // Витрата в підкатегорії через «+ Операція» на Dashboard.
  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: "Операція", exact: true }),
    "Нова операція",
  );
  await sheet.getByLabel("Сума").fill("9000000");
  await sheet.getByRole("button", { name: parent, exact: true }).click();
  await sheet
    .getByRole("group", { name: `Підкатегорії «${parent}»` })
    .getByRole("button", { name: child, exact: true })
    .click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 9 000 000,00 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  // У легенді — батьківська категорія з усією сумою; рядка підкатегорії немає.
  const legend = card.getByRole("list");
  const row = legend.getByRole("link", { name: new RegExp(`^${parent}`) });
  await expect(row).toContainText(formatUah(big as Kopecks));
  await expect(row).toContainText(/\d+\s%/);
  await expect(card.getByText(child)).toHaveCount(0);
  const rows = await legend.getByRole("listitem").count();
  expect(rows).toBeGreaterThanOrEqual(1);
  expect(rows).toBeLessThanOrEqual(5);
  // Назва для читачів екрана — частини через кому, а не злиті блоки.
  await expect(row).toHaveAccessibleName(new RegExp(`^${parent}\\s*,\\s*\\d+\\s%\\s*,`));

  // Кільце Recharts гідратується без розбіжностей із серверним HTML.
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (/hydrat/i.test(message.text())) hydrationErrors.push(message.text());
  });
  await page.reload();
  await expect(card.locator("path.recharts-sector").first()).toBeVisible();
  expect(hydrationErrors).toEqual([]);

  // Рядок веде в історію витрат місяця з фільтром батьківської категорії (з підкатегоріями).
  await row.click();
  await expect(page).toHaveURL(
    /\/finance\?.*type=expense.*category=|\/finance\?.*category=.*type=expense/,
  );
  const summary = page.getByRole("region", { name: "Підсумок за фільтрами" });
  await expect(summary).toContainText(`−${formatUah(big as Kopecks)}`);

  // Прибрати за собою: операцію, рахунок, підкатегорію, категорію.
  const edit = await openDialog(
    page,
    page.getByRole("button", { name: new RegExp(`^Витрата .*${account}`) }),
    "Редагування операції",
  );
  await edit.getByRole("button", { name: "Видалити", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: amount("Видалити витрату 9 000 000,00 ₴[?]") })
    .getByRole("button", { name: "Видалити", exact: true })
    .click();
  await expect(edit).toBeHidden();

  await page.goto("/finance/accounts");
  await page.getByRole("button", { name: new RegExp(`^${account},`) }).click();
  await page
    .getByRole("dialog", { name: "Рахунок" })
    .getByRole("button", { name: "Видалити" })
    .click();
  const deleteAccount = page.getByRole("alertdialog", { name: `Видалити рахунок «${account}»?` });
  await deleteAccount.getByRole("button", { name: "Видалити" }).click();
  await expect(deleteAccount).toBeHidden();

  await page.goto("/finance/categories");
  for (const name of [child, parent]) {
    await page.getByRole("button", { name: new RegExp(`^${name}[,.]`) }).click();
    await page
      .getByRole("dialog", { name: "Категорія" })
      .getByRole("button", { name: "Видалити" })
      .click();
    const deleteCategory = page.getByRole("alertdialog", { name: `Видалити категорію «${name}»?` });
    await deleteCategory.getByRole("button", { name: "Видалити" }).click();
    await expect(deleteCategory).toBeHidden();
  }
});
