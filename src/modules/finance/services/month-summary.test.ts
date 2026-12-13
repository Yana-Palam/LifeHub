// Підсумки місяця (roadmap день 22): сервіс передає агрегації межі календарного місяця, без дати
// бере сьогодні за Києвом, з `tx` — клієнт викликача. Агрегацію замінено моком (SQL — у
// tests/integration/finance/month-summary.test.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toIsoDate } from "@/shared/dates";
import type { Tx } from "@/shared/db";
import { toKopecks } from "@/shared/money";

const mocks = vi.hoisted(() => ({
  sumIncomeExpense: vi.fn(),
  todayInKyiv: vi.fn(),
  db: { marker: "db" },
}));

vi.mock("@/shared/db", () => ({ db: mocks.db }));
vi.mock("@/shared/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/dates")>()),
  todayInKyiv: mocks.todayInKyiv,
}));
vi.mock("../repository/transaction-history-repository", () => ({
  sumIncomeExpense: mocks.sumIncomeExpense,
}));

const { getMonthSummary } = await import("./month-summary");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.sumIncomeExpense.mockResolvedValue({
    income: toKopecks(500_00),
    expense: toKopecks(120_45),
  });
});

describe("getMonthSummary", () => {
  it.each([
    ["2026-01-31", "2026-01-01", "2026-01-31"],
    ["2026-02-01", "2026-02-01", "2026-02-28"],
    ["2028-02-15", "2028-02-01", "2028-02-29"],
    ["2026-12-31", "2026-12-01", "2026-12-31"],
    ["2027-01-01", "2027-01-01", "2027-01-31"],
  ])("дата %s → період %s … %s", async (date, start, end) => {
    const summary = await getMonthSummary({ date: toIsoDate(date) });
    expect(mocks.sumIncomeExpense).toHaveBeenCalledExactlyOnceWith(
      { from: toIsoDate(start), to: toIsoDate(end) },
      mocks.db,
    );
    expect(summary).toEqual({
      month: { start: toIsoDate(start), end: toIsoDate(end) },
      income: 500_00,
      expense: 120_45,
    });
    expect(mocks.todayInKyiv).not.toHaveBeenCalled();
  });

  it("без дати — поточний місяць за Києвом", async () => {
    mocks.todayInKyiv.mockReturnValue(toIsoDate("2026-12-13"));
    const summary = await getMonthSummary();
    expect(mocks.todayInKyiv).toHaveBeenCalledOnce();
    expect(summary.month).toEqual({
      start: toIsoDate("2026-12-01"),
      end: toIsoDate("2026-12-31"),
    });
  });

  it("з tx — запит у транзакції викликача", async () => {
    const tx = { marker: "tx" } as unknown as Tx;
    await getMonthSummary({ date: toIsoDate("2026-03-10") }, tx);
    expect(mocks.sumIncomeExpense).toHaveBeenCalledExactlyOnceWith(
      { from: toIsoDate("2026-03-01"), to: toIsoDate("2026-03-31") },
      tx,
    );
  });

  it("помилка агрегації не ковтається", async () => {
    mocks.sumIncomeExpense.mockRejectedValue(new Error("db down"));
    await expect(getMonthSummary({ date: toIsoDate("2026-03-10") })).rejects.toThrow("db down");
  });
});
