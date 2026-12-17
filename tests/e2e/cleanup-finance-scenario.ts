// Прибирання даних e2e-сценарію фінансів (tests/e2e/finance-scenario.spec.ts) — окремий процес
// (tsx), бо згенерований Prisma Client — ESM, а Playwright завантажує TS як CommonJS. Запускається
// з afterEach, тож дані прибираються й тоді, коли сценарій упав посередині.
// Очікує DATABASE_URL = TEST_DATABASE_URL і JSON з точними назвами в LIFEHUB_E2E_CLEANUP:
// { "accounts": string[], "categories": string[] }. Видаляє лише записи з цими назвами.
import { getTestDatabaseUrl } from "../integration/test-database-url";

// Не експортується: імпорт цього файлу зі spec запустив би main(). Та сама назва — у spec.
const E2E_CLEANUP_ENV = "LIFEHUB_E2E_CLEANUP";

interface CleanupTargets {
  accounts: string[];
  categories: string[];
}

function readTargets(): CleanupTargets {
  const raw = process.env[E2E_CLEANUP_ENV];
  if (!raw) throw new Error(`cleanup: ${E2E_CLEANUP_ENV} не задано.`);
  const parsed = JSON.parse(raw) as Partial<CleanupTargets>;
  const isNames = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((name) => typeof name === "string" && name.length > 0);
  if (!isNames(parsed.accounts) || !isNames(parsed.categories)) {
    throw new Error("cleanup: очікуються непорожні назви рахунків і категорій.");
  }
  return { accounts: parsed.accounts, categories: parsed.categories };
}

async function main() {
  // Як і prepare-database.ts: стираємо лише в гілці `test`.
  if (process.env.DATABASE_URL !== getTestDatabaseUrl()) {
    throw new Error("cleanup: DATABASE_URL має дорівнювати TEST_DATABASE_URL.");
  }
  const { accounts, categories } = readTargets();

  // `db` підключається лише після перевірок вище.
  const { db } = await import("@/shared/db");
  try {
    await db.$transaction(async (tx) => {
      const accountIds = (
        await tx.account.findMany({ where: { name: { in: accounts } }, select: { id: true } })
      ).map(({ id }) => id);
      const categoryIds = (
        await tx.category.findMany({ where: { name: { in: categories } }, select: { id: true } })
      ).map(({ id }) => id);
      // Операції сценарію: на його рахунках (в обидва боки переказу) або в його категоріях.
      await tx.transaction.deleteMany({
        where: {
          OR: [
            { accountId: { in: accountIds } },
            { toAccountId: { in: accountIds } },
            { categoryId: { in: categoryIds } },
          ],
        },
      });
      await tx.account.deleteMany({ where: { id: { in: accountIds } } });
      // Спершу підкатегорії, потім батьківські (FK RESTRICT).
      await tx.category.deleteMany({ where: { id: { in: categoryIds }, parentId: { not: null } } });
      await tx.category.deleteMany({ where: { id: { in: categoryIds } } });
    });
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`[e2e cleanup] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
