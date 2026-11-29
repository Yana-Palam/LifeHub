// Вхід і обмеження спроб на справжній БД (TECHNICAL_PLAN §8: 5 невдалих спроб за 15 хв).
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { verifyCredentials } from "@/shared/auth/credentials";
import { hashPassword } from "@/shared/auth/password";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const EMAIL = "owner@lifehub.test";
const PASSWORD = "правильний-пароль-123";
const START = new Date("2026-11-28T10:00:00.000Z");
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);

async function failTimes(count: number, email = EMAIL, startMinute = 0) {
  for (let index = 0; index < count; index += 1) {
    await expect(
      verifyCredentials(db, { email, password: "хибний" }, at(startMinute + index)),
    ).resolves.toEqual({ ok: false, reason: "invalid" });
  }
}

let userId: string;

beforeEach(async () => {
  await resetDatabase();
  const user = await db.user.create({
    data: { email: EMAIL, passwordHash: await hashPassword(PASSWORD) },
  });
  userId = user.id;
});

afterAll(async () => {
  await db.$disconnect();
});

describe("verifyCredentials", () => {
  it("правильні дані — успіх; email нормалізується", async () => {
    await expect(
      verifyCredentials(db, { email: "  Owner@LifeHub.TEST ", password: PASSWORD }, START),
    ).resolves.toEqual({ ok: true, user: { id: userId, email: EMAIL } });
  });

  it("хибний пароль і неіснуючий email — однакова відповідь, невдача записується", async () => {
    await expect(
      verifyCredentials(db, { email: EMAIL, password: "хибний" }, START),
    ).resolves.toEqual({ ok: false, reason: "invalid" });
    await expect(
      verifyCredentials(db, { email: "nobody@lifehub.test", password: PASSWORD }, START),
    ).resolves.toEqual({ ok: false, reason: "invalid" });
    expect(await db.loginAttempt.count({ where: { email: EMAIL } })).toBe(1);
    expect(await db.loginAttempt.count({ where: { email: "nobody@lifehub.test" } })).toBe(1);
  });

  it.each([
    [{}],
    [{ email: "not-an-email", password: PASSWORD }],
    [{ email: EMAIL, password: "" }],
    [{ email: EMAIL, password: "x".repeat(257) }],
    [null],
  ])("некоректний ввід %j — invalid", async (input) => {
    await expect(verifyCredentials(db, input, START)).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("після 5 невдач за 15 хв блокується навіть правильний пароль", async () => {
    await failTimes(5);
    await expect(
      verifyCredentials(db, { email: EMAIL, password: PASSWORD }, at(5)),
    ).resolves.toEqual({ ok: false, reason: "locked", retryAfterMinutes: 10 });
    // Під час блокування пароль не перевіряється і нові невдачі не додаються.
    expect(await db.loginAttempt.count()).toBe(5);
  });

  it("4 невдачі — правильний пароль ще проходить і очищує лічильник", async () => {
    await failTimes(4);
    await expect(
      verifyCredentials(db, { email: EMAIL, password: PASSWORD }, at(4)),
    ).resolves.toMatchObject({ ok: true });
    expect(await db.loginAttempt.count({ where: { email: EMAIL } })).toBe(0);
  });

  it("блокування знімається, коли найстаріша невдача виходить за 15 хв", async () => {
    await failTimes(5);
    await expect(
      verifyCredentials(db, { email: EMAIL, password: PASSWORD }, at(14)),
    ).resolves.toMatchObject({ ok: false, reason: "locked", retryAfterMinutes: 1 });
    await expect(
      verifyCredentials(db, { email: EMAIL, password: PASSWORD }, at(15)),
    ).resolves.toMatchObject({ ok: true });
  });

  it("лічильник окремий для кожного email (з урахуванням регістру — один ключ)", async () => {
    await failTimes(5, "intruder@lifehub.test");
    await expect(
      verifyCredentials(db, { email: EMAIL, password: PASSWORD }, at(5)),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      verifyCredentials(db, { email: "INTRUDER@lifehub.test", password: "x" }, at(5)),
    ).resolves.toMatchObject({ ok: false, reason: "locked" });
  });

  it("невдачі поза вікном прибираються з таблиці — для всіх email", async () => {
    await failTimes(2);
    await failTimes(1, "random-1@lifehub.test");
    await failTimes(1, EMAIL, 30);
    expect(await db.loginAttempt.count()).toBe(1);
  });

  it("пачка паралельних запитів не обходить ліміт: рівно 5 перевірок пароля, решта — locked", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyCredentials(db, { email: EMAIL, password: "хибний" }, at(1)),
      ),
    );
    expect(results.filter((result) => !result.ok && result.reason === "invalid")).toHaveLength(5);
    expect(results.filter((result) => !result.ok && result.reason === "locked")).toHaveLength(3);
    expect(await db.loginAttempt.count({ where: { email: EMAIL } })).toBe(5);
  });
});
