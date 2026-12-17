// Категорії (roadmap день 11; FIN-5, BR-15, PRODUCT Q13): створити категорію і підкатегорію →
// перейменувати → архівувати → її немає в дереві й у виборі. Desktop (діалог) і 375 px (висувна
// панель). База спільна для обох проєктів — назви містять назву проєкту.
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

/** Кнопка рядка категорії: aria-label починається з назви. */
function rowName(name: string): RegExp {
  return new RegExp(`^${name}[,.]`);
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("категорія: створити підкатегорію → перейменувати → архівувати → її немає у виборі", async ({
  page,
}, testInfo) => {
  const parent = `Спорт ${testInfo.project.name}`;
  const child = `Басейн ${testInfo.project.name}`;
  const renamed = `Плавання ${testInfo.project.name}`;

  await page
    .getByRole("navigation", { name: "Розділи фінансів" })
    .getByRole("link", { name: "Категорії" })
    .click();
  await expect(page).toHaveURL(/\/finance\/categories$/);
  const kindTabs = page.getByRole("navigation", { name: "Тип категорій" });
  await expect(kindTabs.getByRole("link", { name: "Витрати" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Категорія верхнього рівня.
  await page.getByRole("button", { name: "Додати категорію" }).first().click();
  const createDialog = page.getByRole("dialog", { name: "Нова категорія" });
  // Порожня назва — помилка поля без запиту на сервер.
  await createDialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(createDialog.getByText("Введіть назву категорії")).toBeVisible();
  await createDialog.getByLabel("Назва").fill(parent);
  await expect(createDialog.getByRole("radio", { name: "Витрата" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await createDialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(page.getByText(`Категорію «${parent}» створено`)).toBeVisible();
  await expect(createDialog).toBeHidden();

  // Підкатегорія — з форми батьківської категорії, батько вже вибраний.
  const parentRow = page.getByRole("button", { name: rowName(parent) });
  await parentRow.click();
  const editParent = page.getByRole("dialog", { name: "Категорія" });
  await editParent.getByRole("button", { name: "Підкатегорія" }).click();
  const childDialog = page.getByRole("dialog", { name: "Нова категорія" });
  await expect(
    childDialog.getByLabel("Батьківська категорія").locator("option:checked"),
  ).toHaveText(parent);
  await childDialog.getByLabel("Назва").fill(child);
  await childDialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(page.getByText(`Категорію «${child}» створено`)).toBeVisible();

  const subList = page.getByRole("list", { name: `Підкатегорії «${parent}»` });
  await expect(subList.getByRole("button", { name: rowName(child) })).toBeVisible();
  await expect(parentRow).toContainText("1 підкатегорія");

  // Дубль назви серед сусідів — помилка під полем.
  await page.getByRole("button", { name: "Додати категорію" }).first().click();
  const duplicateDialog = page.getByRole("dialog", { name: "Нова категорія" });
  await duplicateDialog.getByLabel("Назва").fill(child.toUpperCase());
  await duplicateDialog.getByLabel("Батьківська категорія").selectOption({ label: parent });
  await duplicateDialog.getByRole("button", { name: "Додати категорію" }).click();
  await expect(duplicateDialog.getByText("Категорія з такою назвою вже є")).toBeVisible();
  await duplicateDialog.getByRole("button", { name: "Закрити" }).click();
  await expect(duplicateDialog).toBeHidden();

  // Перейменування.
  await subList.getByRole("button", { name: rowName(child) }).click();
  const editChild = page.getByRole("dialog", { name: "Категорія" });
  await expect(editChild.getByLabel("Назва")).toHaveValue(child);
  await editChild.getByLabel("Назва").fill(renamed);
  await editChild.getByRole("button", { name: "Зберегти зміни" }).click();
  // Курсор Playwright лишається на місці кнопки, а на 375 px toast з'являється саме там: Sonner
  // зупиняє таймер, поки над toast курсор, і той не зникає, перекриваючи рядок (день 26).
  await page.mouse.move(0, 0);
  await expect(page.getByText(`Зміни в «${renamed}» збережено`)).toBeVisible();
  const renamedRow = subList.getByRole("button", { name: rowName(renamed) });
  await expect(renamedRow).toBeVisible();

  // Архівування з підтвердженням (BR-15).
  await renamedRow.click();
  await page
    .getByRole("dialog", { name: "Категорія" })
    .getByRole("button", { name: "Архівувати" })
    .click();
  const confirm = page.getByRole("alertdialog", { name: `Архівувати категорію «${renamed}»?` });
  await confirm.getByRole("button", { name: "Архівувати" }).click();
  await expect(page.getByText(`Категорію «${renamed}» архівовано`)).toBeVisible();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("button", { name: rowName(renamed) })).toHaveCount(0);
  await expect(parentRow).not.toContainText("підкатегорі");

  const archivedBlock = page.locator("details");
  await archivedBlock.getByText(/^Архівні · \d+$/).click();
  await expect(
    archivedBlock.getByRole("button", { name: rowName(`${parent} › ${renamed}`) }),
  ).toBeVisible();

  // Архівуємо батьківську — у виборі батька її більше немає.
  await page.getByRole("button", { name: "Додати категорію" }).first().click();
  const pickerDialog = page.getByRole("dialog", { name: "Нова категорія" });
  const picker = pickerDialog.getByLabel("Батьківська категорія");
  await expect(picker.locator("option", { hasText: parent })).toHaveCount(1);
  await pickerDialog.getByRole("button", { name: "Закрити" }).click();

  await parentRow.click();
  await page
    .getByRole("dialog", { name: "Категорія" })
    .getByRole("button", { name: "Архівувати" })
    .click();
  await page
    .getByRole("alertdialog", { name: `Архівувати категорію «${parent}»?` })
    .getByRole("button", { name: "Архівувати" })
    .click();
  await expect(page.getByText(`Категорію «${parent}» архівовано`)).toBeVisible();

  await page.getByRole("button", { name: "Додати категорію" }).first().click();
  const afterDialog = page.getByRole("dialog", { name: "Нова категорія" });
  await expect(
    afterDialog.getByLabel("Батьківська категорія").locator("option", { hasText: parent }),
  ).toHaveCount(0);
  await afterDialog.getByRole("button", { name: "Закрити" }).click();

  // Підкатегорію архівної батьківської не відновити (Q13).
  await archivedBlock
    .getByRole("button", { name: `Відновити категорію «${parent} › ${renamed}»` })
    .click();
  await expect(page.getByText(`Спершу відновіть категорію «${parent}»`)).toBeVisible();

  // Вкладка «Доходи» — тип у URL.
  await kindTabs.getByRole("link", { name: "Доходи" }).click();
  await expect(page).toHaveURL(/\/finance\/categories\?kind=income$/);
  await expect(page.getByRole("button", { name: rowName(parent) })).toHaveCount(0);
});
