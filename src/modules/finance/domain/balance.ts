// Баланс рахунку — чисті функції без I/O (PRODUCT §10.2, TECHNICAL_PLAN §9.3; roadmap день 13).
// Баланс не зберігається: сервіс агрегує суми транзакцій у SQL (`AccountMovementTotals`),
// а тут вони складаються з початковим балансом лише цілочисельною арифметикою `shared/money`.
//
//   баланс на дату D = початковий баланс
//                    + Σ income на рахунку (дата ≤ D)    − Σ expense з рахунку (дата ≤ D)
//                    + Σ transfer на рахунок (дата ≤ D)   − Σ transfer з рахунку (дата ≤ D)
//
// Переказ змінює баланси двох рахунків, але не є ні доходом, ні витратою (BR-2). Дата початкового
// балансу на формулу не впливає (PRODUCT Q14). Баланс може бути від'ємним (Q9).
import { add, negate, subtract, ZERO_KOPECKS, type Kopecks } from "@/shared/money";

import type { TransactionType } from "./transaction";

/** Мінімум полів транзакції, що визначають її вплив на баланс. */
export interface BalanceMovement {
  type: TransactionType;
  /** Сума в копійках, завжди > 0 (BR-12): напрямок визначає тип. */
  amount: Kopecks;
  /** Рахунок доходу/витрати або рахунок «звідки» для переказу. */
  accountId: string;
  /** Рахунок «куди» — лише для переказу. */
  toAccountId: string | null;
}

/** Суми транзакцій рахунку до дати включно — результат SQL-агрегації. */
export interface AccountMovementTotals {
  income: Kopecks;
  expense: Kopecks;
  transferIn: Kopecks;
  transferOut: Kopecks;
}

export const EMPTY_MOVEMENT_TOTALS: Readonly<AccountMovementTotals> = {
  income: ZERO_KOPECKS,
  expense: ZERO_KOPECKS,
  transferIn: ZERO_KOPECKS,
  transferOut: ZERO_KOPECKS,
};

/** Баланс = початковий + доходи − витрати + перекази на рахунок − перекази з рахунку. */
export function computeAccountBalance(
  openingBalance: Kopecks,
  totals: AccountMovementTotals,
): Kopecks {
  const inflow = add(add(openingBalance, totals.income), totals.transferIn);
  return subtract(subtract(inflow, totals.expense), totals.transferOut);
}

/**
 * На скільки транзакція змінює баланс рахунку `accountId`: дохід — `+`, витрата — `−`,
 * переказ «звідки» — `−`, переказ «куди» — `+`; транзакція іншого рахунку — `0`.
 * Визначення формули по одній операції: еталон для тестів агрегації і попереднього показу змін.
 */
export function accountBalanceDelta(movement: BalanceMovement, accountId: string): Kopecks {
  switch (movement.type) {
    case "income":
      return movement.accountId === accountId ? movement.amount : ZERO_KOPECKS;
    case "expense":
      return movement.accountId === accountId ? negate(movement.amount) : ZERO_KOPECKS;
    case "transfer":
      if (movement.accountId === accountId) return negate(movement.amount);
      if (movement.toAccountId === accountId) return movement.amount;
      return ZERO_KOPECKS;
  }
}
