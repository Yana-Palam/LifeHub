// Дохід і витрата (roadmap день 15; FIN-3, USER_FLOWS §1–§2, BR-12, BR-13): «+ Операція» →
// форма → збереження → баланс рахунку змінився. Desktop (діалог з бічної панелі) і 375 px
// (висувна панель з нижньої). База спільна для обох проєктів — назви містять назву проєкту.
import { expect, test, type Locator, type Page } from "@playwright/test";

import { e2eCredentials } from "./credentials";

async function login(page: Page) {
  const { email, password } = e2eCredentials();
  await page.goto("/login?from=%2Ffinance%2Faccounts");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/finance\/accounts$/);
}

/** Сума з нерозривними пробілами, як її форматує formatUah. */
function amount(text: string): RegExp {
  return new RegExp(text.replace(/ /g, "\\s"));
}

/**
 * Клік, що відкриває діалог, з повтором: одразу після `page.goto` кнопка може бути ще не
 * гідратована (клік губиться, діалог не відкривається).
 */
async function openDialog(page: Page, button: Locator, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await button.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return dialog;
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
}

/** Відкриває «Нову операцію» кнопкою «+» (на телефоні — нижня панель, на desktop — бічна). */
async function openNewOperation(page: Page): Promise<Locator> {
  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: "Нова операція" }),
    "Нова операція",
  );
  // Варіанти завантажуються при відкритті — чекаємо на форму.
  await expect(sheet.getByLabel("Сума")).toBeVisible();
  return sheet;
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("операція: витрата й дохід зберігаються й змінюють баланс рахунку", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const account = `Гаманець ${project}`;
  const coffee = `Кава ${project}`;
  const gifts = `Подарунки ${project}`;

  // Рахунок з початковим балансом 1 000 ₴ і категорії обох типів.
  const accountDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await accountDialog.getByLabel("Назва").fill(account);
  await accountDialog.getByLabel("Початковий баланс").fill("1000");
  await accountDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${account}» створено`)).toBeVisible();
  await createCategory(page, coffee, "Витрата");
  await createCategory(page, gifts, "Дохід");

  // Порожня форма — помилки полів без запиту на сервер; витрата — тип за замовчуванням.
  let sheet = await openNewOperation(page);
  await expect(sheet.getByRole("radio", { name: "Витрата" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(sheet.getByText("Введіть суму")).toBeVisible();
  await expect(sheet.getByText("Оберіть категорію")).toBeVisible();

  // Нуль — помилка поля (BR-12).
  await sheet.getByLabel("Сума").fill("0");
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(sheet.getByText("Сума має бути більшою за 0")).toBeVisible();

  // Витрата 250,50 ₴.
  await sheet.getByLabel("Сума").fill("250.5");
  await sheet.getByRole("button", { name: coffee, exact: true }).click();
  await expect(sheet.getByRole("button", { name: coffee, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Категорій доходу у витраті немає (BR-13).
  await expect(sheet.getByRole("button", { name: gifts, exact: true })).toHaveCount(0);
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByLabel("Опис").fill("Капучино");
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 250,50 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  // Дохід 100 ₴: перемикач типу показує категорії доходів; рахунок — останній використаний.
  sheet = await openNewOperation(page);
  await sheet.getByRole("radio", { name: "Дохід" }).click();
  await expect(sheet.getByRole("button", { name: coffee, exact: true })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: account, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sheet.getByLabel("Сума").fill("100");
  await sheet.getByRole("button", { name: gifts, exact: true }).click();
  await sheet.getByRole("button", { name: "Зберегти дохід" }).click();
  await expect(page.getByText(amount("Дохід 100,00 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  // Баланс: 1 000 − 250,50 + 100 = 849,50 ₴ (PRODUCT §10.2).
  await page.goto("/finance/accounts");
  const row = page.getByRole("button", { name: new RegExp(`^${account},`) });
  await expect(row).toContainText(amount("849,50 ₴"));
});

test("історія: збережені операції — у групі «Сьогодні» з сумами зі знаком", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const account = `Історія ${project}`;
  const books = `Книжки ${project}`;
  const bonus = `Бонус ${project}`;

  const accountDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await accountDialog.getByLabel("Назва").fill(account);
  await accountDialog.getByLabel("Початковий баланс").fill("0");
  await accountDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${account}» створено`)).toBeVisible();
  await createCategory(page, books, "Витрата");
  await createCategory(page, bonus, "Дохід");

  let sheet = await openNewOperation(page);
  await sheet.getByLabel("Сума").fill("1234.56");
  await sheet.getByRole("button", { name: books, exact: true }).click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByLabel("Опис").fill(`Словник ${project}`);
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 1 234,56 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  sheet = await openNewOperation(page);
  await sheet.getByRole("radio", { name: "Дохід" }).click();
  await sheet.getByLabel("Сума").fill("500");
  await sheet.getByRole("button", { name: bonus, exact: true }).click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByRole("button", { name: "Зберегти дохід" }).click();
  await expect(page.getByText(amount("Дохід 500,00 ₴ збережено"))).toBeVisible();

  await page.goto("/finance");
  const today = page.getByRole("region", { name: /^Сьогодні, \d{1,2} / });
  // Витрата — з описом як назвою; дохід без опису — назва категорії; підпис «Категорія · Рахунок».
  const expense = today.getByRole("listitem").filter({ hasText: `Словник ${project}` });
  await expect(expense).toContainText(`${books} · ${account}`);
  await expect(expense).toContainText(amount("−1 234,56 ₴"));
  const income = today.getByRole("listitem").filter({ hasText: `${bonus} · ${account}` });
  await expect(income).toContainText(amount("\\+500,00 ₴"));
  // Новіша операція — вище (у межах дня — за часом внесення).
  await expect(today.getByRole("listitem").first()).toContainText(`${bonus} · ${account}`);
});

test("редагування й видалення: створити → змінити → видалити, баланс після кожної дії", async ({
  page,
}, testInfo) => {
  // Roadmap день 17, USER_FLOWS §4: тип не змінюється, видалення — з підтвердженням.
  const project = testInfo.project.name;
  const account = `Зміни ${project}`;
  const lunch = `Обіди ${project}`;
  const taxi = `Таксі ${project}`;
  const balanceRow = () => page.getByRole("button", { name: new RegExp(`^${account},`) });

  const accountDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await accountDialog.getByLabel("Назва").fill(account);
  await accountDialog.getByLabel("Початковий баланс").fill("1000");
  await accountDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${account}» створено`)).toBeVisible();
  await createCategory(page, lunch, "Витрата");
  await createCategory(page, taxi, "Витрата");

  // Створити: витрата 300 ₴ → баланс 700 ₴.
  const sheet = await openNewOperation(page);
  await sheet.getByLabel("Сума").fill("300");
  await sheet.getByRole("button", { name: lunch, exact: true }).click();
  await sheet.getByRole("button", { name: account, exact: true }).click();
  await sheet.getByLabel("Опис").fill(`Бізнес-ланч ${project}`);
  await sheet.getByRole("button", { name: "Зберегти витрату" }).click();
  await expect(page.getByText(amount("Витрату 300,00 ₴ збережено"))).toBeVisible();
  await page.goto("/finance/accounts");
  await expect(balanceRow()).toContainText(amount("700,00 ₴"));

  // Змінити: суму, категорію й опис → баланс 550 ₴; тип змінити не можна.
  await page.goto("/finance");
  let edit = await openDialog(
    page,
    page.getByRole("button", { name: new RegExp(`^Витрата −300,00.₴, Бізнес-ланч ${project}`) }),
    "Редагування операції",
  );
  await expect(edit.getByLabel("Сума")).toHaveValue(/^300/);
  await expect(edit.getByRole("radio", { name: "Витрата" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(edit.getByRole("radio", { name: "Дохід" })).toBeDisabled();
  await expect(
    edit.getByText("Тип не змінюється — видаліть операцію й створіть нову"),
  ).toBeVisible();
  await expect(edit.getByRole("button", { name: lunch, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await edit.getByLabel("Сума").fill("450");
  await edit.getByRole("button", { name: taxi, exact: true }).click();
  await edit.getByLabel("Опис").fill(`Поїздка ${project}`);
  await edit.getByRole("button", { name: "Зберегти зміни" }).click();
  await expect(page.getByText("Зміни збережено")).toBeVisible();
  await expect(edit).toBeHidden();
  const row = page.getByRole("listitem").filter({ hasText: `Поїздка ${project}` });
  await expect(row).toContainText(`${taxi} · ${account}`);
  await expect(row).toContainText(amount("−450,00 ₴"));
  await page.goto("/finance/accounts");
  await expect(balanceRow()).toContainText(amount("550,00 ₴"));

  // Видалити з підтвердженням: «Скасувати» нічого не змінює; «Видалити» → баланс 1 000 ₴.
  await page.goto("/finance");
  const openEdit = () =>
    openDialog(
      page,
      page.getByRole("button", { name: new RegExp(`^Витрата −450,00.₴, Поїздка ${project}`) }),
      "Редагування операції",
    );
  edit = await openEdit();
  await edit.getByRole("button", { name: "Видалити", exact: true }).click();
  let confirm = page.getByRole("alertdialog", { name: amount("Видалити витрату 450,00 ₴[?]") });
  await expect(confirm).toContainText(`Баланс рахунку «${account}» зміниться`);
  await expect(confirm).toContainText("Відновити операцію не можна");
  await confirm.getByRole("button", { name: "Скасувати" }).click();
  await expect(confirm).toBeHidden();
  await expect(edit.getByRole("button", { name: "Зберегти зміни" })).toBeVisible();
  await edit.getByRole("button", { name: "Видалити", exact: true }).click();
  confirm = page.getByRole("alertdialog", { name: amount("Видалити витрату 450,00 ₴[?]") });
  await confirm.getByRole("button", { name: "Видалити", exact: true }).click();
  await expect(page.getByText(amount("Витрату 450,00 ₴ видалено"))).toBeVisible();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("listitem").filter({ hasText: `Поїздка ${project}` })).toHaveCount(0);
  await page.goto("/finance/accounts");
  await expect(balanceRow()).toContainText(amount("1 000,00 ₴"));
});
