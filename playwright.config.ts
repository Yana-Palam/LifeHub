// E2E-тести (TECHNICAL_PLAN §11): Playwright, Chromium, desktop + телефон 375 px.
// Застосунок запускається окремим `next dev` на гілці Neon `test` (ніколи не на `dev`):
// tests/e2e/global-setup.ts застосовує міграції, очищає базу й створює тестового користувача.
import { defineConfig, devices } from "@playwright/test";

import { getTestDatabaseUrl } from "./tests/integration/test-database-url";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

// Кидає зрозумілу помилку, якщо TEST_DATABASE_URL не задано або він вказує на базу розробки.
const testDatabaseUrl = getTestDatabaseUrl();

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Один користувач і одна база на всі тести — послідовно, без гонок за сесію й ліміт входу.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Перший запит до сторінки в `next dev` компілює її, а Neon може «прокидатися» (ADR 0002).
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "github" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "uk-UA",
    timezoneId: "Europe/Kyiv",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile",
      // Телефон 375 px (AGENTS.md: перевірка UI на 375 px) на тому ж Chromium.
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: `${baseURL}/login`,
    // Чужий сервер на цьому порту міг би працювати з базою `dev` — завжди запускаємо свій.
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: testDatabaseUrl },
    stdout: "ignore",
    stderr: "pipe",
  },
});
