// Підготовка гілки Neon `test` до e2e — окремий процес (tsx), бо згенерований Prisma Client —
// ESM з import.meta, а Playwright завантажує TS як CommonJS. Запускає tests/e2e/global-setup.ts.
// Очікує DATABASE_URL = TEST_DATABASE_URL і пароль тестового користувача в LIFEHUB_E2E_PASSWORD.
import applyTestMigrations from "../integration/global-setup";
import { resetDatabase } from "../integration/reset-database";
import { getTestDatabaseUrl } from "../integration/test-database-url";

import { E2E_PASSWORD_ENV, E2E_USER_EMAIL } from "./credentials";

async function main() {
  // Повторна перевірка безпеки в цьому процесі: стираємо лише гілку `test`.
  if (process.env.DATABASE_URL !== getTestDatabaseUrl()) {
    throw new Error("prepare-database: DATABASE_URL має дорівнювати TEST_DATABASE_URL.");
  }
  const password = process.env[E2E_PASSWORD_ENV];
  if (!password) throw new Error(`prepare-database: ${E2E_PASSWORD_ENV} не задано.`);

  applyTestMigrations();

  // `db` лінивий (reset-database імпортує його статично, але підключення ще не відкрито):
  // з'єднання з DATABASE_URL (гілка `test`) з'явиться лише після перевірок вище.
  const { db } = await import("@/shared/db");
  const { seedUser } = await import("@/shared/auth/seed-user");
  try {
    // Очищує й LoginAttempt — ліміт спроб входу щоразу починається з нуля.
    await resetDatabase();
    await seedUser(db, { email: E2E_USER_EMAIL, password });
  } finally {
    await db.$disconnect();
  }
  console.log("[e2e] Гілку `test` підготовлено: міграції, очищення, тестовий користувач.");
}

main().catch((error: unknown) => {
  console.error(`[e2e] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
