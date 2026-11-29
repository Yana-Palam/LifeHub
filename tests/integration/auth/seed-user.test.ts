// Сид початкового користувача (TECHNICAL_PLAN §7.4, §8): ідемпотентний, лише один користувач.
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { verifyPassword } from "@/shared/auth/password";
import { seedUser } from "@/shared/auth/seed-user";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const EMAIL = "owner@lifehub.test";
const PASSWORD = "довгий-пароль-1";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("seedUser", () => {
  it("створює користувача з нормалізованим email і хешем argon2id", async () => {
    await expect(seedUser(db, { email: " Owner@LifeHub.test", password: PASSWORD })).resolves.toBe(
      "created",
    );
    const user = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(user.passwordHash, PASSWORD)).resolves.toBe(true);
  });

  it("повторний запуск не дублює й не змінює користувача", async () => {
    await seedUser(db, { email: EMAIL, password: PASSWORD });
    const before = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
    await expect(seedUser(db, { email: EMAIL, password: PASSWORD })).resolves.toBe("unchanged");
    expect(await db.user.count()).toBe(1);
    const after = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it("новий пароль в env — оновлює хеш того самого користувача", async () => {
    await seedUser(db, { email: EMAIL, password: PASSWORD });
    await expect(seedUser(db, { email: EMAIL, password: "інший-пароль-22" })).resolves.toBe(
      "password-updated",
    );
    expect(await db.user.count()).toBe(1);
    const user = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
    await expect(verifyPassword(user.passwordHash, "інший-пароль-22")).resolves.toBe(true);
  });

  it("інший email при наявному користувачі — помилка, другого не створює", async () => {
    await seedUser(db, { email: EMAIL, password: PASSWORD });
    await expect(
      seedUser(db, { email: "second@lifehub.test", password: PASSWORD }),
    ).rejects.toThrow("вже є користувач з іншим email");
    expect(await db.user.count()).toBe(1);
  });

  it.each([
    [{ email: undefined, password: PASSWORD }, "AUTH_USER_EMAIL не задано."],
    [{ email: "not-an-email", password: PASSWORD }, "AUTH_USER_EMAIL — некоректний email."],
    [{ email: EMAIL, password: undefined }, "AUTH_USER_PASSWORD не задано."],
    [{ email: EMAIL, password: "короткий" }, "щонайменше 12 символів"],
  ])("некоректні змінні середовища %j — зрозуміла помилка", async (input, message) => {
    await expect(seedUser(db, input)).rejects.toThrow(message);
    expect(await db.user.count()).toBe(0);
  });
});
