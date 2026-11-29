// Початковий користувач із змінних середовища (TECHNICAL_PLAN §7.4, §8). Реєстрації немає:
// єдиний спосіб створити користувача чи змінити пароль — цей ідемпотентний сид.
import { z } from "zod";

import type { DbClient } from "@/shared/db";

import { MAX_PASSWORD_LENGTH } from "./credentials";
import { normalizeEmail } from "./login-throttle";
import { hashPassword, verifyPassword } from "./password";

export const MIN_PASSWORD_LENGTH = 12;

const seedUserSchema = z.object({
  email: z
    .string({ error: "AUTH_USER_EMAIL не задано." })
    .transform(normalizeEmail)
    .pipe(z.email({ error: "AUTH_USER_EMAIL — некоректний email." })),
  password: z
    .string({ error: "AUTH_USER_PASSWORD не задано." })
    .min(MIN_PASSWORD_LENGTH, {
      error: `AUTH_USER_PASSWORD — щонайменше ${MIN_PASSWORD_LENGTH} символів.`,
    })
    .max(MAX_PASSWORD_LENGTH, {
      error: `AUTH_USER_PASSWORD — не довше ${MAX_PASSWORD_LENGTH} символів.`,
    }),
});

export type SeedUserResult = "created" | "password-updated" | "unchanged";

/**
 * Користувача немає → створює; є з цим email → оновлює хеш, лише якщо пароль змінився;
 * у БД уже інший користувач → помилка (застосунок для одного користувача, другого не створюємо).
 */
export async function seedUser(
  client: DbClient,
  input: { email: string | undefined; password: string | undefined },
): Promise<SeedUserResult> {
  const parsed = seedUserSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
  }
  const { email, password } = parsed.data;

  const users = await client.user.findMany({
    select: { id: true, email: true, passwordHash: true },
  });
  const other = users.find((user) => user.email !== email);
  if (other) {
    throw new Error(
      "У базі вже є користувач з іншим email. LifeHub — для одного користувача: " +
        "змініть AUTH_USER_EMAIL на наявний email або видаліть зайвого користувача вручну.",
    );
  }

  const existing = users.find((user) => user.email === email);
  if (!existing) {
    await client.user.create({ data: { email, passwordHash: await hashPassword(password) } });
    return "created";
  }
  if (await verifyPassword(existing.passwordHash, password)) return "unchanged";

  await client.user.update({
    where: { id: existing.id },
    data: { passwordHash: await hashPassword(password) },
  });
  return "password-updated";
}
