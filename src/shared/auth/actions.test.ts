import { CredentialsSignin, AuthError } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signInMock, signOutMock, requireUserMock } = vi.hoisted(() => ({
  signInMock: vi.fn(),
  signOutMock: vi.fn(),
  requireUserMock: vi.fn(),
}));

vi.mock("./auth", () => ({ signIn: signInMock, signOut: signOutMock }));
vi.mock("./guard", () => ({ requireUser: requireUserMock }));

import { loginAction, logoutAction } from "./actions";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  signInMock.mockReset();
  signOutMock.mockReset();
  requireUserMock.mockReset();
});

describe("loginAction", () => {
  it("передає дані в signIn і повертає лише на внутрішній шлях", async () => {
    signInMock.mockResolvedValue(undefined);
    await loginAction(undefined, form({ email: "a@b.c", password: "p", from: "//evil.example" }));
    expect(signInMock).toHaveBeenCalledWith("credentials", {
      email: "a@b.c",
      password: "p",
      redirectTo: "/",
    });
  });

  it("невірні дані — загальне повідомлення, email зберігається", async () => {
    const error = new CredentialsSignin();
    error.code = "invalid";
    signInMock.mockRejectedValue(error);
    await expect(loginAction(undefined, form({ email: "a@b.c", password: "x" }))).resolves.toEqual({
      error: "Невірний email або пароль.",
      email: "a@b.c",
    });
  });

  it("блокування — повідомлення з хвилинами", async () => {
    const error = new CredentialsSignin();
    error.code = "locked:9";
    signInMock.mockRejectedValue(error);
    await expect(loginAction(undefined, form({ email: "a@b.c", password: "x" }))).resolves.toEqual({
      error: "Забагато невдалих спроб. Спробуйте через 9 хв.",
      email: "a@b.c",
    });
  });

  it("інша помилка Auth.js — загальне повідомлення без деталей", async () => {
    signInMock.mockRejectedValue(new AuthError("db is down"));
    await expect(loginAction(undefined, form({ email: "a@b.c", password: "x" }))).resolves.toEqual({
      error: "Не вдалося увійти. Спробуйте ще раз.",
      email: "a@b.c",
    });
  });

  it("редірект після успіху (NEXT_REDIRECT) і неочікувані помилки летять далі", async () => {
    signInMock.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(loginAction(undefined, form({ email: "a@b.c", password: "p" }))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
  });
});

describe("logoutAction", () => {
  it("спершу guard, потім вихід із редіректом на /login", async () => {
    requireUserMock.mockResolvedValue({ id: "u1" });
    await logoutAction();
    expect(requireUserMock).toHaveBeenCalledOnce();
    expect(signOutMock).toHaveBeenCalledWith({ redirectTo: "/login" });
  });

  it("без сесії guard зупиняє виконання — signOut не викликається", async () => {
    requireUserMock.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(signOutMock).not.toHaveBeenCalled();
  });
});
