// Обробка помилок (roadmap день 25; USER_FLOWS «Загальні правила», TECHNICAL_PLAN §10): збій сервера
// чи мережі не скидає введене, повтор не створює дубля, втрачена сесія — не «збій сервера».
// Збої імітує Playwright на рівні мережі — штучних помилок у коді застосунку немає.
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";

import { e2eCredentials } from "./credentials";

async function fillLogin(page: Page) {
  const { email, password } = e2eCredentials();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти" }).click();
}

async function login(page: Page) {
  await page.goto("/login?from=%2Ffinance%2Faccounts");
  await fillLogin(page);
  await expect(page).toHaveURL(/\/finance\/accounts$/);
}

/** Клік з повтором: одразу після `page.goto` кнопка може бути ще не гідратована. */
async function openDialog(page: Page, button: Locator, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await button.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return dialog;
}

const openAccountForm = (page: Page) =>
  openDialog(page, page.getByRole("button", { name: "Додати рахунок" }).first(), "Новий рахунок");

const accountRow = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name},`) });

async function createAccount(page: Page, name: string) {
  const dialog = await openAccountForm(page);
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByLabel("Початковий баланс").fill("1000");
  await dialog.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function deleteAccount(page: Page, name: string) {
  await accountRow(page, name).click();
  const dialog = page.getByRole("dialog", { name: "Рахунок" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Видалити" }).click();
  const confirm = page.getByRole("alertdialog", { name: `Видалити рахунок «${name}»?` });
  await confirm.getByRole("button", { name: "Видалити" }).click();
  await expect(confirm).toBeHidden();
  await expect(accountRow(page, name)).toHaveCount(0);
}

/** Запит Server Action, у тілі якого є `field` (щоб не зачепити завантаження варіантів). */
const isActionWith = (request: Request, field: string) =>
  request.method() === "POST" && (request.postData() ?? "").includes(field);

/** Один наступний запит дії з `field` обробляє `handler`, решта йде як завжди. */
async function interceptOnce(
  page: Page,
  field: string,
  handler: (route: import("@playwright/test").Route) => Promise<void>,
) {
  let done = false;
  await page.route("**/*", async (route) => {
    if (done || !isActionWith(route.request(), field)) return route.fallback();
    done = true;
    await handler(route);
  });
}

test("форма рахунку: збій сервера й обрив мережі лишають введене, повтор зберігає", async ({
  page,
  context,
}, testInfo) => {
  const name = `Збій ${testInfo.project.name}`;
  await login(page);
  const dialog = await openAccountForm(page);
  await dialog.getByLabel("Назва").fill(name);
  await dialog.getByLabel("Початковий баланс").fill("1234,5");
  const save = dialog.getByRole("button", { name: "Додати рахунок" });
  const expectKept = async () => {
    await expect(dialog.getByLabel("Назва")).toHaveValue(name);
    await expect(dialog.getByLabel("Початковий баланс")).toHaveValue(/^1\s?234,50$/);
    await expect(save).toBeEnabled();
  };

  await interceptOnce(page, "openingBalance", (route) =>
    route.fulfill({ status: 500, contentType: "text/html", body: "Internal Server Error" }),
  );
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText(/Не вдалося отримати відповідь сервера/);
  await expectKept();

  await context.setOffline(true);
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText(/Немає з'єднання з інтернетом/);
  await expectKept();

  await context.setOffline(false);
  await save.click();
  await expect(page.getByText(`Рахунок «${name}» створено`)).toBeVisible();
  await expect(dialog).toBeHidden();
  await deleteAccount(page, name);
});

test("рахунок: відповідь загубилась — повтор оновлює список; збій видалення видно в діалозі", async ({
  page,
  context,
}, testInfo) => {
  const name = `Загублений ${testInfo.project.name}`;
  const loseResponse = async (route: import("@playwright/test").Route) => {
    await route.fetch();
    await route.abort("connectionreset");
  };
  await login(page);

  // Створення: рахунок уже є, відповіді немає → повтор каже «вже є» і показує його в списку.
  const form = await openAccountForm(page);
  await form.getByLabel("Назва").fill(name);
  await form.getByLabel("Початковий баланс").fill("10");
  await interceptOnce(page, "openingBalance", loseResponse);
  await form.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "Не вдалося" })).toBeVisible();
  await form.getByRole("button", { name: "Додати рахунок" }).click();
  await expect(form.getByText(/з такою назвою вже є/)).toBeVisible();
  await expect(form.getByLabel("Назва")).toHaveValue(name);
  await page.keyboard.press("Escape");
  await expect(form).toBeHidden();
  await expect(accountRow(page, name)).toHaveCount(1);

  // Видалення без сесії: повідомлення й посилання на вхід — у самому діалозі.
  await accountRow(page, name).click();
  await page
    .getByRole("dialog", { name: "Рахунок" })
    .getByRole("button", { name: "Видалити" })
    .click();
  const confirm = page.getByRole("alertdialog", { name: `Видалити рахунок «${name}»?` });
  const remove = confirm.getByRole("button", { name: "Видалити" });
  await context.clearCookies({ name: /authjs\.session-token/ });
  await remove.click();
  await expect(confirm.getByRole("alert")).toHaveText(/Сесію завершено/);
  const [loginTab] = await Promise.all([
    context.waitForEvent("page"),
    confirm.getByRole("link", { name: /Увійти/ }).click(),
  ]);
  await fillLogin(loginTab);
  await expect(loginTab.getByRole("heading", { level: 1, name: "Головна" })).toBeVisible();
  await loginTab.close();

  // Видалення виконано, але відповідь загубилась → повтор прибирає рядок зі списку.
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await loseResponse(route);
  });
  await remove.click();
  await expect(confirm.getByRole("alert")).toHaveText(/Не вдалося отримати відповідь сервера/);
  await remove.click();
  await expect(page.getByText("Рахунок не знайдено")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(accountRow(page, name)).toHaveCount(0);
});

test("операція: відповідь загубилась після збереження — повтор не дублює; сесія зникла — вхід і збереження", async ({
  page,
  context,
}, testInfo) => {
  const project = testInfo.project.name;
  const from = `Звідки ${project}`;
  const to = `Куди ${project}`;
  const lost = `Загублена відповідь ${project}`;
  const expired = `Після входу ${project}`;
  await login(page);
  await createAccount(page, from);
  await createAccount(page, to);

  const fillTransfer = async (sum: string, description: string) => {
    const sheet = await openDialog(
      page,
      page.getByRole("button", { name: "Нова операція" }),
      "Нова операція",
    );
    await sheet.getByRole("radio", { name: "Переказ" }).click();
    await sheet.getByLabel("Сума").fill(sum);
    await sheet
      .getByRole("group", { name: "Рахунки «Звідки»" })
      .getByRole("button", { name: from, exact: true })
      .click();
    await sheet
      .getByRole("group", { name: "Рахунки «Куди»" })
      .getByRole("button", { name: to, exact: true })
      .click();
    await sheet.getByLabel("Опис").fill(description);
    return sheet;
  };
  const saved = (sum: string) => page.getByText(new RegExp(`Переказ ${sum},00\\s₴ збережено`));

  // Сервер зберіг переказ, але відповідь не дійшла.
  let sheet = await fillTransfer("100", lost);
  let serverStatus = 0;
  await interceptOnce(page, "clientRequestId", async (route) => {
    serverStatus = (await route.fetch()).status();
    await route.abort("connectionreset");
  });
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(sheet.getByRole("alert")).toHaveText(/операцію не буде задубльовано/);
  expect(serverStatus).toBe(200);
  await expect(sheet.getByLabel("Сума")).toHaveValue("100,00");
  await expect(sheet.getByLabel("Опис")).toHaveValue(lost);
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(saved("100")).toBeVisible();
  await expect(sheet).toBeHidden();

  // Cookie сесії зникла, поки форма відкрита: повідомлення про сесію, вхід у новій вкладці.
  sheet = await fillTransfer("50", expired);
  await context.clearCookies({ name: /authjs\.session-token/ });
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(sheet.getByRole("alert")).toHaveText(/Сесію завершено\. Увійдіть знову/);
  await expect(page).toHaveURL(/\/finance\/accounts$/);
  const [loginTab] = await Promise.all([
    context.waitForEvent("page"),
    sheet.getByRole("link", { name: /Увійти/ }).click(),
  ]);
  await fillLogin(loginTab);
  await expect(loginTab.getByRole("heading", { level: 1, name: "Головна" })).toBeVisible();
  await loginTab.close();
  await expect(sheet.getByLabel("Сума")).toHaveValue("50,00");
  await expect(sheet.getByLabel("Опис")).toHaveValue(expired);
  await sheet.getByRole("button", { name: "Зберегти переказ" }).click();
  await expect(saved("50")).toBeVisible();
  await expect(sheet).toBeHidden();

  // Обидві операції — рівно по одній; прибираємо їх і рахунки (база спільна).
  await page.goto("/finance");
  for (const description of [lost, expired]) {
    const row = page.getByRole("listitem").filter({ hasText: description });
    await expect(row).toHaveCount(1);
    const edit = await openDialog(page, row.getByRole("button"), "Редагування операції");
    await edit.getByRole("button", { name: "Видалити", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
    await expect(edit).toBeHidden();
    await expect(row).toHaveCount(0);
  }
  await page.goto("/finance/accounts");
  await deleteAccount(page, from);
  await deleteAccount(page, to);
});

test("вхід: обрив мережі лишає форму й email", async ({ page }) => {
  const { email } = e2eCredentials();
  await page.goto("/login");
  await page.route("**/login*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await fillLogin(page);
  await expect(page.locator("#login-error")).toHaveText("Не вдалося увійти. Спробуйте ще раз.");
  await expect(page.getByLabel("Email")).toHaveValue(email);
});

test("невідома адреса — «Сторінку не знайдено» з поверненням на головну", async ({ page }) => {
  await login(page);
  const response = await page.goto("/nemaie-takoi-storinky");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Сторінку не знайдено");
  await page.getByRole("link", { name: "На головну" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Головна" })).toBeVisible();
});
