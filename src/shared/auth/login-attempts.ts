// Лічильник невдалих спроб входу в БД (таблиця LoginAttempt). Лише Prisma, без логіки рішень.
import type { DbClient } from "@/shared/db";

export async function findFailedAttemptTimes(
  client: DbClient,
  email: string,
  since: Date,
): Promise<Date[]> {
  const rows = await client.loginAttempt.findMany({
    where: { email, createdAt: { gt: since } },
    select: { createdAt: true },
  });
  return rows.map((row) => row.createdAt);
}

/**
 * Записує невдачу й прибирає ВСІ записи, що вже вийшли за межі вікна (не лише цього email),
 * щоб перебір випадкових адрес не накопичував рядки назавжди.
 */
export async function recordFailedAttempt(
  client: DbClient,
  email: string,
  now: Date,
  windowStart: Date,
): Promise<void> {
  await client.loginAttempt.create({ data: { email, createdAt: now } });
  await client.loginAttempt.deleteMany({ where: { createdAt: { lte: windowStart } } });
}

export async function clearFailedAttempts(client: DbClient, email: string): Promise<void> {
  await client.loginAttempt.deleteMany({ where: { email } });
}
