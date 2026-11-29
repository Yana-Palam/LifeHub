// Один раз перед e2e: гілка Neon `test` — міграції, очищення, тестовий користувач.
// Облікові дані генеруються на кожен прогін і передаються тестам через process.env
// (воркери Playwright успадковують змінні середовища після globalSetup) — у коді й .env їх немає.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";

import { getTestDatabaseUrl } from "../integration/test-database-url";

import { E2E_EMAIL_ENV, E2E_PASSWORD_ENV, E2E_USER_EMAIL } from "./credentials";

export default function globalSetup() {
  const password = randomBytes(24).toString("base64url");

  // Prisma Client — ESM, тож роботу з БД виконує окремий процес через tsx (як `db:seed`).
  // require/__dirname доступні, бо Playwright завантажує TS як CommonJS (package.json без "type").
  const tsxCli = require.resolve("tsx/cli");
  execFileSync(process.execPath, [tsxCli, path.join(__dirname, "prepare-database.ts")], {
    env: { ...process.env, DATABASE_URL: getTestDatabaseUrl(), [E2E_PASSWORD_ENV]: password },
    stdio: "inherit",
  });

  process.env[E2E_EMAIL_ENV] = E2E_USER_EMAIL;
  process.env[E2E_PASSWORD_ENV] = password;
}
