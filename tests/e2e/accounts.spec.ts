// Рахунки (roadmap день 10; FIN-1, FIN-2, BR-15, PRODUCT Q12): створити з початковим балансом →
// бачу в списку → змінити → архівувати → відновити → видалити. Desktop (діалог) і 375 px
// (висувна панель). База спільна для обох проєктів — назви рахунків містять назву проєкту.
import { expect, test, type Page } from "@playwright/test";

import { e2eCredentials } from "./credentials";

async function login(page: Page) {
  const { email, password } = e2eCredentials();
  await page.goto("/login?from=%2Ffinance");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/finance$/);
}

/** Сума з нерозривними пробілами, як її форматує formatUah. */
function amount(text: string): RegExp {
  return new RegExp(text.replace(/ /g, "\\s"));
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("рахунок: створити з початковим балансом → змінити → архівувати → відновити → видалити", async ({
  page,
}, testInfo) => {
  const name = `Кредитка ${testInfo.project.name}`;
  const renamed = `Кредитна картка ${testInfo.project.name}`;

  // Чип «Рахунки» у шапці «Фінансів».
  await page
    .getByRole("navigation", { name: "Розділи фінансів" })
    .getByRole("link", { name: "Рахунки" })
    .click();
  await expect(page).toHaveURL(/\/finance\/accounts$/);
  await expect(page.getByRole("heading", { level: 1, name: "Фінанси" })).toBeVisible();

  // Створення: від'ємний початковий баланс через «±» (на цифровій клавіатурі iOS мінуса немає).
  await page.getByRole("button", { name: "Додати рахунок" }).first().click();
  const createDialog = page.getByRole("dialog", { name: "Новий рахунок" });
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel("Назва").fill(name);
  await createDialog.getByRole("radio", { name: "Банківський" }).click();
  const balance = createDialog.getByLabel("Початковий баланс");
  await balance.fill("1234.5");
  await createDialog.getByRole("button", { name: "Змінити знак суми" }).click();
  await createDialog.getByLabel("Дата початкового балансу").fill("2026-12-01");
  await expect(balance).toHaveValue(amount("−1 234,50"));
  await createDialog.getByRole("button", { name: "Додати рахунок" }).click();

  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
  await expect(createDialog).toBeHidden();
  const row = page.getByRole("button", { name: new RegExp(`^${name},`) });
  await expect(row).toContainText(amount("−1 234,50 ₴"));
  await expect(row).toContainText("Банківський");
  // День 13: справа — поточний баланс; без операцій він дорівнює початковому (PRODUCT §10.2).
  await expect(row).toHaveAccessibleName(new RegExp(`баланс ${amount("−1 234,50 ₴").source}`));
  await expect(row).not.toContainText("01.12.2026");
  await expect(
    page.getByRole("region", { name: /^Рахунки/ }).getByText("Баланс", { exact: true }),
  ).toBeVisible();

  // Дубль назви серед активних — помилка під полем, форма не закривається.
  await page.getByRole("button", { name: "Додати рахунок" }).first().click();
  const duplicateDialog = page.getByRole("dialog", { name: "Новий рахунок" });
  // Порожня форма — помилки полів без запиту на сервер.
  await duplicateDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(duplicateDialog.getByText("Введіть назву рахунку")).toBeVisible();
  await expect(duplicateDialog.getByText("Введіть суму")).toBeVisible();
  await duplicateDialog.getByLabel("Назва").fill(name.toUpperCase());
  await duplicateDialog.getByLabel("Початковий баланс").fill("0");
  await duplicateDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(duplicateDialog.getByText("Рахунок з такою назвою вже є")).toBeVisible();
  await expect(duplicateDialog.getByLabel("Назва")).toHaveAttribute("aria-invalid", "true");
  await duplicateDialog.getByRole("button", { name: "Закрити" }).click();
  await expect(duplicateDialog).toBeHidden();

  // Некоректна сума — помилка поля, без запиту на сервер.
  await row.click();
  const editDialog = page.getByRole("dialog", { name: "Рахунок" });
  await expect(editDialog.getByLabel("Назва")).toHaveValue(name);
  await expect(editDialog.getByLabel("Початковий баланс")).toHaveValue(amount("−1 234,50"));
  // Дата початкового балансу більше не показується в списку — лише у формі.
  await expect(editDialog.getByLabel("Дата початкового балансу")).toHaveValue("2026-12-01");
  await editDialog.getByLabel("Початковий баланс").fill("12,345");
  await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();
  await expect(editDialog.getByText("Не більше 2 знаків після коми")).toBeVisible();

  // Редагування: нова назва, тип і додатний баланс.
  await editDialog.getByLabel("Назва").fill(renamed);
  await editDialog.getByRole("radio", { name: "Накопичувальний" }).click();
  await editDialog.getByLabel("Початковий баланс").fill("500");
  await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();
  // Курсор не лишаємо на місці кнопки: на 375 px там з'являється toast, і поки над ним курсор,
  // Sonner не закриває його — рядок нижче лишається перекритим (день 26, як у categories.spec).
  await page.mouse.move(0, 0);
  await expect(page.getByText(`Зміни в «${renamed}» збережено`)).toBeVisible();
  await expect(editDialog).toBeHidden();
  const activeList = page.getByRole("region", { name: /^Рахунки/ });
  const renamedRow = activeList.getByRole("button", { name: new RegExp(`^${renamed},`) });
  await expect(renamedRow).toContainText(amount("500,00 ₴"));
  await expect(renamedRow).toContainText("Накопичувальний");
  await expect(page.getByRole("button", { name: new RegExp(`^${name},`) })).toHaveCount(0);

  // Архівування з підтвердженням (BR-15).
  await renamedRow.click();
  await page
    .getByRole("dialog", { name: "Рахунок" })
    .getByRole("button", { name: "Архівувати" })
    .click();
  const archiveConfirm = page.getByRole("alertdialog", {
    name: `Архівувати рахунок «${renamed}»?`,
  });
  await expect(archiveConfirm).toBeVisible();
  await archiveConfirm.getByRole("button", { name: "Архівувати" }).click();
  await expect(page.getByText(`Рахунок «${renamed}» архівовано`)).toBeVisible();
  await expect(archiveConfirm).toBeHidden();

  const archivedBlock = page.locator("details");
  await expect(archivedBlock).not.toHaveAttribute("open");
  await archivedBlock.getByText(/^Архівні · \d+$/).click();
  await expect(
    archivedBlock.getByRole("button", { name: new RegExp(`^${renamed},`) }),
  ).toBeVisible();

  // Назва архівного вільна: новий активний рахунок з нею створюється.
  await page.getByRole("button", { name: "Додати рахунок" }).first().click();
  const twinDialog = page.getByRole("dialog", { name: "Новий рахунок" });
  await twinDialog.getByLabel("Назва").fill(renamed);
  await twinDialog.getByLabel("Початковий баланс").fill("1");
  await twinDialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${renamed}» створено`)).toBeVisible();

  // Відновлення з архіву (Q12): назва зайнята активним — відмова, рахунок лишається в архіві.
  const restoreButton = archivedBlock.getByRole("button", {
    name: `Відновити рахунок «${renamed}»`,
  });
  await restoreButton.click();
  await expect(page.getByText("Активний рахунок з такою назвою вже є")).toBeVisible();
  await expect(restoreButton).toBeVisible();

  // Прибрати двійника — тепер відновлення вдається.
  await activeList.getByRole("button", { name: new RegExp(`^${renamed},`) }).click();
  await page
    .getByRole("dialog", { name: "Рахунок" })
    .getByRole("button", { name: "Видалити" })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  await expect(page.getByText(`Рахунок «${renamed}» видалено`)).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();

  await restoreButton.click();
  await expect(page.getByText(`Рахунок «${renamed}» відновлено`)).toBeVisible();
  await expect(renamedRow).toBeVisible();
  await expect(renamedRow).toContainText(amount("500,00 ₴"));

  // Видалення з підтвердженням (рахунок без транзакцій).
  await renamedRow.click();
  await page
    .getByRole("dialog", { name: "Рахунок" })
    .getByRole("button", { name: "Видалити" })
    .click();
  const deleteConfirm = page.getByRole("alertdialog", { name: `Видалити рахунок «${renamed}»?` });
  await deleteConfirm.getByRole("button", { name: "Видалити" }).click();
  await expect(deleteConfirm).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(`^${renamed},`) })).toHaveCount(0);
});
