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
