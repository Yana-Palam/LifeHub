// Витрати за категоріями місяця (DSH-4, FIN-9, PRODUCT §10.2, BR-2, BR-15; roadmap день 24).
// Межі місяця — `monthBounds` (дата операції — `DATE` за Києвом без часу, A4). Похідне значення,
// не зберігається (TECHNICAL_PLAN §15).
import { monthBounds, todayInKyiv, type IsoDate } from "@/shared/dates";
import { db, type Tx } from "@/shared/db";
import { sum } from "@/shared/money";

import { rollUpCategorySpending, type MonthCategorySpending } from "../domain/category-spending";
import {
  expenseByCategoryQuery,
  expenseCategoriesQuery,
  toCategoryAmounts,
} from "../repository/category-spending-repository";

export interface MonthCategorySpendingOptions {
  /** Будь-яка дата місяця. Без неї — поточний місяць за Києвом. */
  date?: IsoDate;
}

/**
 * Витрати календарного місяця за категоріями верхнього рівня: підкатегорії згорнуто в батьківські,
 * перекази не враховуються (BR-2), архівні категорії й рахунки — враховуються (BR-15). Операції з
 * майбутньою датою входять у свій місяць (Q11). `total` дорівнює витратам `getMonthSummary`.
 *
 * Без `tx` обидва запити йдуть однією пакетною транзакцією з `RepeatableRead` — категорії й суми з
 * одного знімка. З `tx` — у транзакції викликача з її рівнем ізоляції. Лише читання.
 */
export async function getMonthCategorySpending(
  options: MonthCategorySpendingOptions = {},
  tx?: Tx,
): Promise<MonthCategorySpending> {
  const month = monthBounds(options.date ?? todayInKyiv());
  let rows, categories;
  if (tx) {
    rows = await expenseByCategoryQuery(month, tx);
    categories = await expenseCategoriesQuery(tx);
  } else {
    [rows, categories] = await db.$transaction(
      [expenseByCategoryQuery(month, db), expenseCategoriesQuery(db)],
      { isolationLevel: "RepeatableRead" },
    );
  }
  const spending = rollUpCategorySpending(toCategoryAmounts(rows), categories);
  return { month, total: sum(spending.map((item) => item.amount)), categories: spending };
}
