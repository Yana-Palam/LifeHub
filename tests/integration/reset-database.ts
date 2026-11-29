// Очищення тестової БД перед кожним тестом: усі таблиці схеми public, крім історії міграцій.
import { db } from "@/shared/db";

export async function resetDatabase(): Promise<void> {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (tables.length === 0) return;
  const list = tables.map(({ tablename }) => `"public"."${tablename.replaceAll('"', '""')}"`);
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list.join(", ")} CASCADE`);
}
