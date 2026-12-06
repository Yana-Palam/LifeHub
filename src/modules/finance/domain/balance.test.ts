import { describe, expect, it } from "vitest";

import { sum, toKopecks, type Kopecks } from "@/shared/money";

import {
  accountBalanceDelta,
  computeAccountBalance,
  EMPTY_MOVEMENT_TOTALS,
  type AccountMovementTotals,
  type BalanceMovement,
} from "./balance";

const k = (value: number): Kopecks => toKopecks(value);

function totals(overrides: Partial<Record<keyof AccountMovementTotals, number>> = {}) {
  return {
    income: k(overrides.income ?? 0),
    expense: k(overrides.expense ?? 0),
    transferIn: k(overrides.transferIn ?? 0),
    transferOut: k(overrides.transferOut ?? 0),
  };
}

describe("computeAccountBalance — PRODUCT §10.2", () => {
  it.each([0, 150_000, -250_050])("без операцій баланс = початковий (%i коп.)", (opening) => {
    expect(computeAccountBalance(k(opening), EMPTY_MOVEMENT_TOTALS)).toBe(opening);
  });

  it("дохід збільшує баланс", () => {
    expect(computeAccountBalance(k(10_000), totals({ income: 5_050 }))).toBe(15_050);
  });

  it("витрата зменшує баланс", () => {
    expect(computeAccountBalance(k(10_000), totals({ expense: 2_599 }))).toBe(7_401);
  });

  it("переказ на рахунок збільшує баланс", () => {
    expect(computeAccountBalance(k(0), totals({ transferIn: 30_000 }))).toBe(30_000);
  });

  it("переказ з рахунку зменшує баланс", () => {
    expect(computeAccountBalance(k(0), totals({ transferOut: 30_000 }))).toBe(-30_000);
  });

  it("усі типи операцій разом", () => {
    expect(
      computeAccountBalance(
        k(100_000),
        totals({ income: 50_000, expense: 20_001, transferIn: 7_000, transferOut: 12_345 }),
      ),
    ).toBe(100_000 + 50_000 - 20_001 + 7_000 - 12_345);
  });

  it("баланс може стати від'ємним (Q9)", () => {
    expect(computeAccountBalance(k(1_000), totals({ expense: 1_001 }))).toBe(-1);
  });

  it("від'ємний початковий баланс повертається до нуля доходом", () => {
    expect(computeAccountBalance(k(-123_456), totals({ income: 123_456 }))).toBe(0);
  });

  it("агрегати більші за ліміт однієї суми рахуються точно", () => {
    expect(computeAccountBalance(k(0), totals({ income: 5_000_000_000_000, expense: 1 }))).toBe(
      4_999_999_999_999,
    );
  });

  it("вихід за безпечний діапазон цілих — RangeError, а не втрата точності", () => {
    expect(() => computeAccountBalance(k(Number.MAX_SAFE_INTEGER), totals({ income: 1 }))).toThrow(
      RangeError,
    );
  });

  it("дробові підсумки не проходять непомітно", () => {
    expect(() =>
      computeAccountBalance(k(0), { ...EMPTY_MOVEMENT_TOTALS, income: 0.5 as Kopecks }),
    ).toThrow(RangeError);
  });
});

describe("accountBalanceDelta", () => {
  const CARD = "card";
  const CASH = "cash";
  const OTHER = "other";

  const income: BalanceMovement = {
    type: "income",
    amount: k(10_000),
    accountId: CARD,
    toAccountId: null,
  };
  const expense: BalanceMovement = {
    type: "expense",
    amount: k(2_500),
    accountId: CARD,
    toAccountId: null,
  };
  const transfer: BalanceMovement = {
    type: "transfer",
    amount: k(4_000),
    accountId: CARD,
    toAccountId: CASH,
  };

  it("дохід: + на своєму рахунку, 0 на інших", () => {
    expect(accountBalanceDelta(income, CARD)).toBe(10_000);
    expect(accountBalanceDelta(income, CASH)).toBe(0);
  });

  it("витрата: − на своєму рахунку, 0 на інших", () => {
    expect(accountBalanceDelta(expense, CARD)).toBe(-2_500);
    expect(accountBalanceDelta(expense, CASH)).toBe(0);
  });

  it("переказ: − на рахунку «звідки», + на рахунку «куди», 0 на інших", () => {
    expect(accountBalanceDelta(transfer, CARD)).toBe(-4_000);
    expect(accountBalanceDelta(transfer, CASH)).toBe(4_000);
    expect(accountBalanceDelta(transfer, OTHER)).toBe(0);
  });

  it("переказ не змінює суму балансів усіх рахунків (BR-2)", () => {
    const deltas = [CARD, CASH, OTHER].map((id) => accountBalanceDelta(transfer, id));
    expect(sum(deltas)).toBe(0);
  });

  it("збігається з computeAccountBalance для набору операцій", () => {
    const movements = [
      income,
      expense,
      transfer,
      { ...transfer, accountId: CASH, toAccountId: CARD },
    ];
    const opening = k(-5_000);
    const viaDeltas = sum([opening, ...movements.map((m) => accountBalanceDelta(m, CARD))]);
    const viaTotals = computeAccountBalance(
      opening,
      totals({ income: 10_000, expense: 2_500, transferOut: 4_000, transferIn: 4_000 }),
    );
    expect(viaDeltas).toBe(viaTotals);
    expect(viaDeltas).toBe(2_500);
  });
});
