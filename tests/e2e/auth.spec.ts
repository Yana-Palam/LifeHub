// Smoke-тест входу (USER_FLOWS: вхід; AC-D3): без сесії — /login, вхід, повернення, вихід.
// Виконується в обох проєктах: desktop (бічна панель) і mobile 375 px («Ще» → «Вийти»).
import { expect, test, type Page } from "@playwright/test";

import { e2eCredentials } from "./credentials";

async function fillLogin(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти" }).click();
}

test("без входу сторінка веде на /login, а API відповідає 401", async ({ page, request }) => {
  await page.goto("/finance");
  await expect(page).toHaveURL(/\/login\?from=%2Ffinance$/);
  await expect(page.getByRole("heading", { level: 1, name: "Вхід" })).toBeVisible();

  const response = await request.get("/api/anything", { maxRedirects: 0 });
  expect(response.status()).toBe(401);
});

test("іконки сайту доступні без входу й підключені на сторінці входу", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
    "href",
    /^\/icon\.svg/,
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    /^\/apple-icon\.png/,
  );
  // ICO — лише неявний запасний (/favicon.ico): з <link sizes="any"> Chrome міг би обрати його
  // замість SVG і в темній вкладці показати світлий знак (DESIGN.md §2.6).
  await expect(page.locator('link[rel="icon"][href^="/favicon.ico"]')).toHaveCount(0);

  for (const [path, type] of [
    ["/icon.svg", "image/svg+xml"],
    ["/apple-icon.png", "image/png"],
    ["/favicon.ico", "image/x-icon"],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain(type);
  }

  // SVG має бути валідним XML: інакше браузер не покаже фавіконку.
  await page.goto("/icon.svg");
  await expect(page.locator("parsererror")).toHaveCount(0);
  await expect(page.locator("svg > rect")).toHaveCount(1);
});

test("невірний пароль показує помилку й лишає на сторінці входу", async ({ page }) => {
  const { email } = e2eCredentials();
  await page.goto("/login");
  await fillLogin(page, email, "неправильний-пароль");

  // Не getByRole("alert"): Next.js додає ще й власний route announcer з role="alert".
  await expect(page.locator("#login-error")).toHaveText("Невірний email або пароль.");
  await expect(page.getByLabel("Пароль")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel("Email")).toHaveValue(email);
});

test("вхід повертає на початкову сторінку, вихід закриває доступ", async ({ page, isMobile }) => {
  const { email, password } = e2eCredentials();

  await page.goto("/finance");
  await expect(page).toHaveURL(/\/login\?from=%2Ffinance$/);
  await fillLogin(page, email, password);

  await expect(page).toHaveURL(/\/finance$/);
  await expect(page.getByRole("heading", { level: 1, name: "Фінанси" })).toBeVisible();

  // З дійсною сесією сторінка входу переадресовує на головну.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);

  if (isMobile) {
    const bottomNav = page.getByRole("navigation", { name: "Основна навігація" });
    await expect(bottomNav).toBeVisible();
    await bottomNav.getByRole("link", { name: "Ще" }).click();
    await expect(page).toHaveURL(/\/more$/);
  } else {
    await expect(page.getByRole("navigation", { name: "Розділи" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Вийти" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Вхід" })).toBeVisible();
});
