// Перевірка облікових даних для входу (TECHNICAL_PLAN §8): Zod → ліміт спроб → argon2.
// Не залежить від Auth.js: провайдер Credentials лише перетворює результат на помилки Auth.js.
import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import type { DbClient } from "@/shared/db";

import { clearFailedAttempts, findFailedAttemptTimes, recordFailedAttempt } from "./login-attempts";
import { evaluateLockout, lockoutWindowStart, normalizeEmail } from "./login-throttle";
import { hashPassword, verifyPassword } from "./password";

/** Обмеження довжини пароля захищає від дорогого хешування гігантських рядків. */
export const MAX_PASSWORD_LENGTH = 256;

export const credentialsSchema = z.object({
  email: z.string().transform(normalizeEmail).pipe(z.email().max(254)),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export type AuthenticatedAccount = { id: string; email: string };

export type CredentialsResult =
  | { ok: true; user: AuthenticatedAccount }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "locked"; retryAfterMinutes: number };

// Хеш-заглушка для неіснуючого email: перевірка триває стільки ж, скільки для справжнього,
// тож час відповіді не видає, чи є такий користувач.
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(crypto.randomUUID());
  return dummyHash;
}

export async function verifyCredentials(
  client: PrismaClient,
  input: unknown,
  now: Date = new Date(),
): Promise<CredentialsResult> {
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { email, password } = parsed.data;

  // Спроби для одного email виконуються строго по черзі (advisory lock до кінця транзакції):
  // інакше пачка паралельних запитів прочитала б лічильник до першого запису й обійшла ліміт.
  return client.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${email}))`;
      return attemptLogin(tx, email, password, now);
    },
    // Запити в черзі на lock чекають усередині транзакції — даємо запас (argon2 + мережа Neon).
    { maxWait: 10_000, timeout: 20_000 },
  );
}

async function attemptLogin(
  client: DbClient,
  email: string,
  password: string,
  now: Date,
): Promise<CredentialsResult> {
  const windowStart = lockoutWindowStart(now);
  const lockout = evaluateLockout(await findFailedAttemptTimes(client, email, windowStart), now);
  if (lockout.locked) {
    return { ok: false, reason: "locked", retryAfterMinutes: lockout.retryAfterMinutes };
  }

  const user = await client.user.findUnique({
    where: { email },
    select: { id: true, email: true, passwordHash: true },
  });
  const passwordMatches = await verifyPassword(
    user?.passwordHash ?? (await getDummyHash()),
    password,
  );

  if (!user || !passwordMatches) {
    await recordFailedAttempt(client, email, now, windowStart);
    return { ok: false, reason: "invalid" };
  }

  await clearFailedAttempts(client, email);
  return { ok: true, user: { id: user.id, email: user.email } };
}
