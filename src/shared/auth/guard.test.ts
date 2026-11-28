import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, redirectMock, findUniqueMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findUniqueMock: vi.fn(),
  // Як і справжній redirect() з next/navigation, зупиняє виконання винятком.
  redirectMock: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("./auth", () => ({ auth: authMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/shared/db", () => ({ db: { user: { findUnique: findUniqueMock } } }));

import { getCurrentUser, requireUser } from "./guard";

const USER_ID = "0193a0c4-7d1e-7000-8000-000000000001";

beforeEach(() => {
  authMock.mockReset();
  redirectMock.mockClear();
  findUniqueMock.mockReset();
  // За замовчуванням користувач сесії існує в БД.
  findUniqueMock.mockImplementation(({ where }: { where: { id: string } }) =>
    Promise.resolve({ id: where.id }),
  );
});

describe("getCurrentUser", () => {
  it("повертає id користувача з сесії", async () => {
    authMock.mockResolvedValue({ user: { id: USER_ID }, expires: "2099-01-01T00:00:00.000Z" });
    await expect(getCurrentUser()).resolves.toEqual({ id: USER_ID });
  });

  it("null без сесії", async () => {
    authMock.mockResolvedValue(null);
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("null, якщо в сесії немає id користувача", async () => {
    authMock.mockResolvedValue({ user: { email: "a@b.c" }, expires: "2099-01-01T00:00:00.000Z" });
    await expect(getCurrentUser()).resolves.toBeNull();
  });
});

describe("getCurrentUser — користувач у БД", () => {
  it("шукає користувача сесії за id", async () => {
    authMock.mockResolvedValue({ user: { id: USER_ID }, expires: "2099-01-01T00:00:00.000Z" });
    await getCurrentUser();
    expect(findUniqueMock).toHaveBeenCalledWith({ where: { id: USER_ID }, select: { id: true } });
  });

  it("сесія видаленого користувача недійсна — null", async () => {
    authMock.mockResolvedValue({ user: { id: USER_ID }, expires: "2099-01-01T00:00:00.000Z" });
    findUniqueMock.mockResolvedValue(null);
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("без сесії до БД не звертається", async () => {
    authMock.mockResolvedValue(null);
    await getCurrentUser();
    expect(findUniqueMock).not.toHaveBeenCalled();
  });
});

describe("requireUser", () => {
  it("сесія видаленого користувача — редірект на /login", async () => {
    authMock.mockResolvedValue({ user: { id: USER_ID }, expires: "2099-01-01T00:00:00.000Z" });
    findUniqueMock.mockResolvedValue(null);
    await expect(requireUser()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("повертає користувача, коли сесія є, без редіректу", async () => {
    authMock.mockResolvedValue({ user: { id: USER_ID }, expires: "2099-01-01T00:00:00.000Z" });
    await expect(requireUser()).resolves.toEqual({ id: USER_ID });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("без сесії — редірект на /login і виконання зупиняється", async () => {
    authMock.mockResolvedValue(null);
    await expect(requireUser()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("сесія без user — теж редірект", async () => {
    authMock.mockResolvedValue({ expires: "2099-01-01T00:00:00.000Z" });
    await expect(requireUser()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
