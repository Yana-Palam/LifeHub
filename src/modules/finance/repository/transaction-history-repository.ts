// Історія операцій (roadmap день 16; TECHNICAL_PLAN §15): сторінка курсором «дата + id» без
// OFFSET і підсумки днів SQL-агрегацією. Назви рахунків і категорії — одним запитом (`select`).
import { fromDbDate, toDbDate, type IsoDate } from "@/shared/dates";
import { db, type DbClient } from "@/shared/db";
import { toKopecks, type Kopecks } from "@/shared/money";

import type { HistoryCursor, HistoryItem } from "../domain/transaction-history";

const HISTORY_SELECT = {
  id: true,
  type: true,
  amount: true,
  date: true,
  description: true,
  account: { select: { id: true, name: true } },
  toAccount: { select: { id: true, name: true } },
  category: {
    select: { id: true, name: true, parentId: true, parent: { select: { name: true } } },
  },
} as const;

/** Від нових до старих; id — однозначний порядок у межах дня (курсор не пропускає й не дублює). */
const HISTORY_ORDER = [{ date: "desc" }, { id: "desc" }] as const;

/**
 * До `take` операцій після курсора (без курсора — з початку) у порядку історії. Курсор —
 * дата й id останнього показаного запису: далі йдуть раніші дати або та сама дата з меншим id.
 */
export async function findHistoryItems(
  cursor: HistoryCursor | null,
  take: number,
  client: DbClient = db,
): Promise<HistoryItem[]> {
  const rows = await client.transaction.findMany({
    where: cursor
      ? {
          OR: [
            { date: { lt: toDbDate(cursor.date) } },
            { date: toDbDate(cursor.date), id: { lt: cursor.id } },
          ],
        }
      : {},
    select: HISTORY_SELECT,
    orderBy: [...HISTORY_ORDER],
    take,
  });
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    amount: toKopecks(row.amount),
    date: fromDbDate(row.date),
    description: row.description,
    account: row.account,
    toAccount: row.toAccount,
    category: row.category
      ? {
          id: row.category.id,
          name: row.category.name,
          parentId: row.category.parentId,
          parentName: row.category.parent?.name ?? null,
        }
      : null,
  }));
}

/** Суми доходів і витрат за датами (перекази не враховуються, BR-2). */
export interface DayIncomeExpense {
  income: Kopecks;
  expense: Kopecks;
}

/** Суми доходів і витрат кожної з `dates` за весь день — групування в SQL. */
export async function sumIncomeExpenseByDates(
  dates: readonly IsoDate[],
  client: DbClient = db,
): Promise<Map<IsoDate, DayIncomeExpense>> {
  const result = new Map<IsoDate, DayIncomeExpense>();
  if (dates.length === 0) return result;
  const rows = await client.transaction.groupBy({
    by: ["date", "type"],
    where: { date: { in: dates.map(toDbDate) }, type: { in: ["income", "expense"] } },
    _sum: { amount: true },
  });
  for (const row of rows) {
    const date = fromDbDate(row.date);
    const totals = result.get(date) ?? { income: toKopecks(0), expense: toKopecks(0) };
    const amount = toKopecks(row._sum.amount ?? 0);
    if (row.type === "income") totals.income = amount;
    else if (row.type === "expense") totals.expense = amount;
    result.set(date, totals);
  }
  return result;
}
