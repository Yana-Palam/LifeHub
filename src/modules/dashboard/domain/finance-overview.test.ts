import { describe, expect, it } from "vitest";

import type { AccountWithBalance } from "@/modules/finance";
import { toIsoDate } from "@/shared/dates";
import type { Kopecks } from "@/shared/money";

import { formatAccountCount, summarizeAccounts } from "./finance-overview";

function account(balance: number, archived = false): AccountWithBalance {
  return {
    id: `id-${balance}-${archived}`,
    name: "Рахунок",
    kind: "bank",
    openingBalance: 0 as Kopecks,
    openingDate: toIsoDate("2026-01-01"),
    sortOrder: 0,
    archivedAt: archived ? new Date("2026-02-01T00:00:00Z") : null,
    balance: balance as Kopecks,
  };
}

describe("summarizeAccounts", () => {
  it("без рахунків — 0 і жодного рахунку", () => {
    expect(summarizeAccounts([])).toEqual({ total: 0, count: 0 });
  });

  it("сумує баланси в копійках, зокрема від'ємні (Q9)", () => {
    expect(summarizeAccounts([account(3_120_00), account(-500_01), account(14_000_50)])).toEqual({
      total: 16_620_49,
      count: 3,
    });
  });

  it("загальний баланс може бути від'ємним", () => {
    expect(summarizeAccounts([account(100_00), account(-250_50)])).toEqual({
      total: -150_50,
      count: 2,
    });
  });

  it("архівні рахунки не входять ні в суму, ні в кількість (§10.2)", () => {
    expect(summarizeAccounts([account(1_00), account(999_00, true)])).toEqual({
      total: 1_00,
      count: 1,
    });
  });

  it("дробова «сума» — помилка, а не тиха втрата точності (BR-8)", () => {
    expect(() => summarizeAccounts([account(0.5)])).toThrow(RangeError);
  });
});

describe("formatAccountCount", () => {
  it.each([
    [0, "0 рахунків"],
    [1, "1 рахунок"],
    [2, "2 рахунки"],
    [4, "4 рахунки"],
    [5, "5 рахунків"],
    [11, "11 рахунків"],
    [12, "12 рахунків"],
    [21, "21 рахунок"],
    [22, "22 рахунки"],
    [111, "111 рахунків"],
  ])("%i → %s", (count, expected) => {
    expect(formatAccountCount(count)).toBe(expected);
  });
});
