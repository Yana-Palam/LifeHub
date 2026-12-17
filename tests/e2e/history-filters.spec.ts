// Фільтри історії (roadmap день 20; FIN-7): пошук і чипи змінюють URL, стан переживає
// перезавантаження, невалідні параметри не ламають сторінку, «Скинути» повертає все.
// Desktop (діалог) і 375 px (висувна панель). База спільна для обох проєктів — назви містять
// назву проєкту; свої рахунки й операцію тест прибирає наприкінці (див. transfers.spec.ts).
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

/** Клік, що відкриває діалог, з повтором (кнопка може бути ще не гідратована). */
async function openDialog(page: Page, button: Locator, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await button.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return dialog;
}

async function createAccount(page: Page, name: string) {
  await page.goto("/finance/accounts");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByLabel("Початковий баланс").fill("1000");
  await dialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
}

/** Чип фільтра за міткою для скрінрідера («Тип: Усі типи»). */
function chip(page: Page, name: string): Locator {
  return page.getByRole("group", { name: "Фільтри операцій" }).getByRole("button", {
    name: new RegExp(`^${name}:`),
  });
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("фільтри історії: пошук, тип, рахунок — у URL, після перезавантаження, скидання", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const from = `Фільтр-звідки ${project}`;
  const to = `Фільтр-куди ${project}`;
  const title = `Фільтр-переказ ${project}`;

  await createAccount(page, from);
  await createAccount(page, to);

  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: "Нова операція" }),
    "Нова операція",
  );
  await expect(sheet.getByLabel("Сума")).toBeVisible();
  await sheet.getByRole("radio", { name: "Переказ" }).click();
  await sheet.getByLabel("Сума").fill("100");
  await sheet
    .getByRole("group", { name: "Рахунки «Звідки»" })
    .getByRole("button", { name: from, exact: true })
    .click();
  await sheet
    .getByRole("group", { name: "Рахунки «Куди»" })
    .getByRole("button", { name: to, exact: true })
    .click();
  await sheet.getByLabel("Опис").fill(title);
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(sheet).toBeHidden();

  const row = page.getByRole("listitem").filter({ hasText: title });

  // Пошук: без урахування регістру; стан — у URL (`q`).
  await page.goto("/finance");
  const search = page.getByRole("searchbox", { name: "Пошук за описом" });
  await search.fill(title.toUpperCase());
  await expect(page).toHaveURL(/[?&]q=/);
  await expect(row).toBeVisible();
  await expect(page.getByText("Це всі знайдені операції")).toBeVisible();

  // Нічого не знайдено → «Скинути фільтри» повертає всю історію.
  await search.fill(`немає такого ${project}`);
  await expect(page.getByText("Нічого не знайдено")).toBeVisible();
  await page.getByRole("link", { name: "Скинути фільтри" }).click();
  await expect(page).toHaveURL(/\/finance$/);
  await expect(search).toHaveValue("");
  await expect(row).toBeVisible();

  // Тип «Доходи» — переказу немає; «Перекази» — є, чип «Категорія» неактивний (BR-13).
  let picker = await openDialog(page, chip(page, "Тип"), "Тип операції");
  await picker.getByRole("button", { name: "Доходи" }).click();
  await expect(page).toHaveURL(/[?&]type=income/);
  await expect(row).toHaveCount(0);
  // Шторка має закритися: інакше openDialog побачить ще видиму попередню (анімація vaul на
  // телефоні) і клікне по кнопці панелі, що зникає (день 26).
  await expect(picker).toBeHidden();
  picker = await openDialog(page, chip(page, "Тип"), "Тип операції");
  await picker.getByRole("button", { name: "Перекази" }).click();
  await expect(page).toHaveURL(/[?&]type=transfer/);
  await expect(row).toBeVisible();
  await expect(chip(page, "Категорія")).toBeDisabled();
  await expect(picker).toBeHidden();

  // Рахунок «куди» знаходить переказ (перекази в обидва боки); фільтри поєднуються.
  picker = await openDialog(page, chip(page, "Рахунок"), "Рахунок");
  await picker.getByRole("button", { name: to, exact: true }).click();
  await expect(page).toHaveURL(/[?&]account=[0-9a-f-]{36}/);
  await expect(page).toHaveURL(/[?&]type=transfer/);
  await expect(row).toBeVisible();
  await expect(chip(page, "Рахунок")).toHaveAccessibleName(`Рахунок: ${to}`);

  // Перезавантаження зберігає фільтри.
  await page.reload();
  await expect(chip(page, "Рахунок")).toHaveAccessibleName(`Рахунок: ${to}`);
  await expect(chip(page, "Тип")).toHaveAccessibleName("Тип: Перекази");
  await expect(row).toBeVisible();

  // «Скинути» в рядку чипів.
  await page
    .getByRole("group", { name: "Фільтри операцій" })
    .getByRole("button", { name: "Скинути" })
    .click();
  await expect(page).toHaveURL(/\/finance$/);
  await expect(chip(page, "Тип")).toHaveAccessibleName("Тип: Усі типи");

  // Невалідні параметри ігноруються — сторінка працює без фільтрів.
  await page.goto("/finance?type=refund&from=2026-02-30&account=1&q=");
  await expect(chip(page, "Тип")).toHaveAccessibleName("Тип: Усі типи");
  await expect(chip(page, "Період")).toHaveAccessibleName("Період: Увесь час");
  await expect(row).toBeVisible();

  // Прибрати за собою: операцію, потім рахунки (база спільна для всіх e2e).
  const edit = await openDialog(
    page,
    page.getByRole("button", { name: new RegExp(`^Переказ 100,00.₴, ${title}`) }),
    "Редагування операції",
  );
  await edit.getByRole("button", { name: "Видалити", exact: true }).click();
  const confirm = page.getByRole("alertdialog");
  await confirm.getByRole("button", { name: "Видалити", exact: true }).click();
  await expect(row).toHaveCount(0);

  await page.goto("/finance/accounts");
  for (const name of [from, to]) {
    await page.getByRole("button", { name: new RegExp(`^${name},`) }).click();
    const accountDialog = page.getByRole("dialog", { name: "Рахунок" });
    await expect(accountDialog).toBeVisible();
    await accountDialog.getByRole("button", { name: "Видалити" }).click();
    const deleteConfirm = page.getByRole("alertdialog", { name: `Видалити рахунок «${name}»?` });
    await deleteConfirm.getByRole("button", { name: "Видалити" }).click();
    await expect(deleteConfirm).toBeHidden();
    await expect(page.getByRole("button", { name: new RegExp(`^${name},`) })).toHaveCount(0);
  }
});
