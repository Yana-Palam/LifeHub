// Підсумки місяця (DSH-2, PRODUCT §10.2, BR-2; roadmap день 22). Дата операції — календарна
// дата за Києвом без часу (A4), тож межі місяця — це просто перша й остання дата (`monthBounds`).
// Сума — та сама SQL-агрегація, що й підсумок історії (`sumIncomeExpense`), з періодом місяця:
// умови «лише доходи й витрати» не дублюються. Похідне значення, не зберігається (TECHNICAL_PLAN §15).
import { monthBounds, todayInKyiv, type IsoDate } from "@/shared/dates";
import { db, type Tx } from "@/shared/db";

import type { MonthSummary } from "../domain/month-summary";
import { sumIncomeExpense } from "../repository/transaction-history-repository";

export interface MonthSummaryOptions {
  /** Будь-яка дата місяця. Без неї — поточний місяць за Києвом. */
  date?: IsoDate;
}

/**
 * Доходи й витрати календарного місяця (перекази не враховуються, BR-2). Операції з майбутньою
 * датою входять у свій місяць (Q11): підсумок поточного місяця охоплює його повністю, а не по
 * сьогодні. Архівні рахунки й категорії не виключаються — це фактичні операції (BR-15).
 * Лише читання: з `tx` запит іде в транзакції викликача.
 */
export async function getMonthSummary(
  options: MonthSummaryOptions = {},
  tx?: Tx,
): Promise<MonthSummary> {
  const month = monthBounds(options.date ?? todayInKyiv());
  const { income, expense } = await sumIncomeExpense(
    { from: month.start, to: month.end },
    tx ?? db,
  );
  return { month, income, expense };
}
