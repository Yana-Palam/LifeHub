import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "./password";

describe("hashPassword / verifyPassword", () => {
  it("хеш — argon2id з параметрами OWASP, пароль у ньому не міститься", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hash).not.toContain("correct horse");
  });

  it("однаковий пароль дає різні хеші (сіль)", async () => {
    expect(await hashPassword("same-password-123")).not.toBe(
      await hashPassword("same-password-123"),
    );
  });

  it("правильний пароль проходить, хибний — ні", async () => {
    const hash = await hashPassword("пароль-українською-1");
    await expect(verifyPassword(hash, "пароль-українською-1")).resolves.toBe(true);
    await expect(verifyPassword(hash, "пароль-українською-2")).resolves.toBe(false);
  });

  it("пошкоджений хеш — false, а не виняток", async () => {
    await expect(verifyPassword("not-a-hash", "whatever")).resolves.toBe(false);
  });
});
