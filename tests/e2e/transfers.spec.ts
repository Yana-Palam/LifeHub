// Переказ між рахунками (roadmap день 19; FIN-4, USER_FLOWS §3–§4, BR-2, BR-14): «+ Операція» →
// «Переказ» → збереження → баланси обох рахунків; той самий рахунок обрати не можна; в історії —
// «Переказ · Звідки → Куди» без знака; зміна й видалення переказу. Desktop і 375 px; база
// спільна для обох проєктів — назви містять назву проєкту, а рахунки наприкінці видаляються.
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

/** Клік, що відкриває діалог, з повтором (кнопка може бути ще не гідратована). */
async function openDialog(page: Page, button: Locator, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await button.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return dialog;
}

async function createAccount(page: Page, name: string, opening: string) {
  await page.goto("/finance/accounts");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Додати рахунок" }).first(),
    "Новий рахунок",
  );
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByLabel("Початковий баланс").fill(opening);
  await dialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
}

function balanceRow(page: Page, account: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^${account},`) });
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("переказ: створити → баланси обох рахунків → історія → змінити → видалити", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name;
  const card = `Картка ${project}`;
  const cash = `Готівка ${project}`;
  const title = `Банкомат ${project}`;

  await createAccount(page, card, "10000");
  await createAccount(page, cash, "500");

  // Нова операція → «Переказ»: введена сума переходить у форму переказу.
  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: "Нова операція" }),
    "Нова операція",
  );
  await expect(sheet.getByLabel("Сума")).toBeVisible();
  await sheet.getByLabel("Сума").fill("2000");
  await sheet.getByRole("radio", { name: "Переказ" }).click();
  await expect(sheet.getByRole("radio", { name: "Переказ" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(sheet.getByLabel("Сума")).toHaveValue(/^2\s?000/);

  const from = sheet.getByRole("group", { name: "Рахунки «Звідки»" });
  const to = sheet.getByRole("group", { name: "Рахунки «Куди»" });

  // «Куди» — обов'язковий; без нього — помилка поля без запиту на сервер.
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(sheet.getByText("Оберіть рахунок, на який переказуєте")).toBeVisible();

  // Той самий рахунок обрати не можна (BR-14): рахунок «Звідки» у «Куди» неактивний.
  await from.getByRole("button", { name: card, exact: true }).click();
  await expect(to.getByRole("button", { name: new RegExp(`^${card}`) })).toBeDisabled();
  await to.getByRole("button", { name: cash, exact: true }).click();
  // Вибір у «Звідки» рахунку, вибраного в «Куди», скидає «Куди».
  await from.getByRole("button", { name: cash, exact: true }).click();
  const cashInTo = to.getByRole("button", { name: new RegExp(`^${cash}`) });
  await expect(cashInTo).toBeDisabled();
  await expect(cashInTo).toHaveAttribute("aria-pressed", "false");
  // «Куди» порожнє — збереження показує помилку поля, а не зберігає переказ.
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(sheet.getByText("Оберіть рахунок, на який переказуєте")).toBeVisible();
  await from.getByRole("button", { name: card, exact: true }).click();
  await to.getByRole("button", { name: cash, exact: true }).click();
  await sheet.getByLabel("Опис").fill(title);
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(page.getByText(amount("Переказ 2 000,00 ₴ збережено"))).toBeVisible();
  await expect(sheet).toBeHidden();

  // Баланси: картка 10 000 − 2 000, готівка 500 + 2 000 (PRODUCT §10.2).
  await page.goto("/finance/accounts");
  await expect(balanceRow(page, card)).toContainText(amount("8 000,00 ₴"));
  await expect(balanceRow(page, cash)).toContainText(amount("2 500,00 ₴"));

  // Історія: «Переказ · Звідки → Куди», сума без знака (BR-2).
  await page.goto("/finance");
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText(`Переказ · ${card} → ${cash}`);
  await expect(row).toContainText(amount("2 000,00 ₴"));
  await expect(row).not.toContainText(/[+−]\s?2\s000/);

  // Змінити: суму й напрямок рахунку «куди»; тип змінити не можна.
  let edit = await openDialog(
    page,
    page.getByRole("button", { name: new RegExp(`^Переказ 2.000,00.₴, ${title}`) }),
    "Редагування операції",
  );
  await expect(edit.getByLabel("Сума")).toHaveValue(/^2\s?000/);
  await expect(edit.getByRole("radio", { name: "Витрата" })).toBeDisabled();
  await expect(
    edit.getByText("Тип не змінюється — видаліть операцію й створіть нову"),
  ).toBeVisible();
  const editFrom = edit.getByRole("group", { name: "Рахунки «Звідки»" });
  const editTo = edit.getByRole("group", { name: "Рахунки «Куди»" });
  await expect(editFrom.getByRole("button", { name: card, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(editTo.getByRole("button", { name: cash, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await edit.getByLabel("Сума").fill("750");
  await edit.getByRole("button", { name: "Зберегти зміни" }).click();
  await expect(page.getByText("Зміни збережено")).toBeVisible();
  await expect(edit).toBeHidden();
  await page.goto("/finance/accounts");
  await expect(balanceRow(page, card)).toContainText(amount("9 250,00 ₴"));
  await expect(balanceRow(page, cash)).toContainText(amount("1 250,00 ₴"));

  // Видалити з підтвердженням → баланси повертаються.
  await page.goto("/finance");
  edit = await openDialog(
    page,
    page.getByRole("button", { name: new RegExp(`^Переказ 750,00.₴, ${title}`) }),
    "Редагування операції",
  );
  await edit.getByRole("button", { name: "Видалити", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: amount("Видалити переказ 750,00 ₴[?]") });
  await expect(confirm).toContainText(`${card} → ${cash}`);
  await expect(confirm).toContainText(`Баланси рахунків «${card}» і «${cash}» зміняться`);
  await confirm.getByRole("button", { name: "Видалити", exact: true }).click();
  await expect(page.getByText(amount("Переказ 750,00 ₴ видалено"))).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  await page.goto("/finance/accounts");
  await expect(balanceRow(page, card)).toContainText(amount("10 000,00 ₴"));
  await expect(balanceRow(page, cash)).toContainText(amount("500,00 ₴"));

  // Прибрати свої рахунки (операцій на них уже немає): база спільна для всіх e2e, і зайві рядки
  // в списку рахунків на 375 px зсувають рядки інших тестів під повідомлення.
  // Один клік (як у accounts.spec): повторний клік під час появи панелі на телефоні закрив би її.
  for (const name of [card, cash]) {
    await balanceRow(page, name).click();
    const accountDialog = page.getByRole("dialog", { name: "Рахунок" });
    await expect(accountDialog).toBeVisible();
    await accountDialog.getByRole("button", { name: "Видалити" }).click();
    const deleteConfirm = page.getByRole("alertdialog", { name: `Видалити рахунок «${name}»?` });
    await deleteConfirm.getByRole("button", { name: "Видалити" }).click();
    await expect(deleteConfirm).toBeHidden();
    await expect(balanceRow(page, name)).toHaveCount(0);
  }
});
