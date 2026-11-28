import { describe, expect, it } from "vitest";

import { decideProxy } from "./proxy-decision";

const guest = (pathname: string, search = "") => decideProxy({ pathname, search, signedIn: false });
const user = (pathname: string, search = "") => decideProxy({ pathname, search, signedIn: true });

describe("decideProxy — без сесії", () => {
  it("головна → /login без from", () => {
    expect(guest("/")).toEqual({ type: "redirect", location: "/login" });
  });

  it("сторінка → /login?from=<шлях із query>", () => {
    expect(guest("/finance/budgets", "?month=2026-11")).toEqual({
      type: "redirect",
      location: "/login?from=%2Ffinance%2Fbudgets%3Fmonth%3D2026-11",
    });
  });

  it("сторінка входу доступна", () => {
    expect(guest("/login")).toEqual({ type: "next" });
  });

  it("ендпоінти Auth.js доступні", () => {
    expect(guest("/api/auth/session")).toEqual({ type: "next" });
    expect(guest("/api/auth/callback/credentials")).toEqual({ type: "next" });
  });

  it("інші API — 401, а не редірект", () => {
    expect(guest("/api/export/transactions")).toEqual({ type: "unauthorized" });
    expect(guest("/api")).toEqual({ type: "unauthorized" });
  });

  it("схожі на виключення шляхи не пропускаються", () => {
    expect(guest("/login-help")).toMatchObject({ type: "redirect" });
    expect(guest("/api/authx")).toEqual({ type: "unauthorized" });
    expect(guest("/travel/files/ticket.png")).toMatchObject({ type: "redirect" });
  });
});

describe("decideProxy — з сесією", () => {
  it("сторінки й API доступні", () => {
    expect(user("/")).toEqual({ type: "next" });
    expect(user("/finance")).toEqual({ type: "next" });
    expect(user("/api/export/transactions")).toEqual({ type: "next" });
  });

  it("/login пропускається: дійсність сесії перевіряє сама сторінка (інакше — цикл редіректів)", () => {
    expect(user("/login")).toEqual({ type: "next" });
    expect(user("/login", "?from=%2Fgoals")).toEqual({ type: "next" });
  });
});
