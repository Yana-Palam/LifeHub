// Історія операцій (roadmap день 16; TECHNICAL_PLAN §15): сторінка курсором «дата + id» без
// OFFSET і підсумки днів SQL-агрегацією; фільтри (день 20) — одна умова для сторінки й підсумків. Назви рахунків і категорії — одним запитом (`select`).
import type { Prisma } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, type IsoDate } from "@/shared/dates";
import { db, type DbClient } from "@/shared/db";
import { apostropheVariants } from "@/shared/lib/apostrophe";
import { toKopecks, type Kopecks } from "@/shared/money";

import type {
  HistoryCursor,
  HistoryFilters,
  HistoryItem,
  HistorySummary,
} from "../domain/transaction-history";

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
 * Екранує `\`, `%` і `_` для `LIKE`: Prisma `contains` передає текст у шаблон як є, тож без
 * цього «100%» знаходило б і «1000». Символ екранування в PostgreSQL за замовчуванням — `\`.
 */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Умова фільтрів історії (roadmap день 20, FIN-7). Рахунок — і «звідки», і «куди» переказу;
 * категорія — вона сама та її підкатегорії; пошук — `ILIKE` за описом з кожним варіантом
 * апострофа (`apostropheVariants`).
 */
export function historyFilterWhere(filters: HistoryFilters): Prisma.TransactionWhereInput {
  const and: Prisma.TransactionWhereInput[] = [];
  if (filters.from || filters.to) {
    and.push({
      date: {
        ...(filters.from ? { gte: toDbDate(filters.from) } : {}),
        ...(filters.to ? { lte: toDbDate(filters.to) } : {}),
      },
    });
  }
  if (filters.type) and.push({ type: filters.type });
  if (filters.accountId) {
    and.push({ OR: [{ accountId: filters.accountId }, { toAccountId: filters.accountId }] });
  }
  if (filters.categoryId) {
    and.push({
      OR: [{ categoryId: filters.categoryId }, { category: { parentId: filters.categoryId } }],
    });
  }
  if (filters.query) {
    and.push({
      OR: apostropheVariants(filters.query).map((variant) => ({
        description: { contains: escapeLike(variant), mode: "insensitive" as const },
      })),
    });
  }
  return and.length > 0 ? { AND: and } : {};
}

/**
 * До `take` операцій, що пройшли фільтри, після курсора (без курсора — з початку) у порядку
 * історії. Курсор — дата й id останнього показаного запису: далі йдуть раніші дати або та сама
 * дата з меншим id.
 */
export async function findHistoryItems(
  cursor: HistoryCursor | null,
  take: number,
  filters: HistoryFilters = {},
  client: DbClient = db,
): Promise<HistoryItem[]> {
  const cursorWhere: Prisma.TransactionWhereInput = cursor
    ? {
        OR: [
          { date: { lt: toDbDate(cursor.date) } },
          { date: toDbDate(cursor.date), id: { lt: cursor.id } },
        ],
      }
    : {};
  const rows = await client.transaction.findMany({
    where: { AND: [historyFilterWhere(filters), cursorWhere] },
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

/** Лише доходи й витрати — перекази в підсумки не входять (BR-2). */
const INCOME_EXPENSE_WHERE: Prisma.TransactionWhereInput = { type: { in: ["income", "expense"] } };

/**
 * Суми доходів і витрат кожної з `dates` за весь день серед операцій, що пройшли фільтри, —
 * групування в SQL.
 */
export async function sumIncomeExpenseByDates(
  dates: readonly IsoDate[],
  filters: HistoryFilters = {},
  client: DbClient = db,
): Promise<Map<IsoDate, DayIncomeExpense>> {
  const result = new Map<IsoDate, DayIncomeExpense>();
  if (dates.length === 0) return result;
  const rows = await client.transaction.groupBy({
    by: ["date", "type"],
    where: {
      AND: [
        { date: { in: dates.map(toDbDate) } },
        INCOME_EXPENSE_WHERE,
        historyFilterWhere(filters),
      ],
    },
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

/** Доходи й витрати всіх операцій, що пройшли фільтри (весь набір, не сторінка), — SQL-агрегація. */
export async function sumIncomeExpense(
  filters: HistoryFilters = {},
  client: DbClient = db,
): Promise<HistorySummary> {
  const rows = await client.transaction.groupBy({
    by: ["type"],
    where: { AND: [INCOME_EXPENSE_WHERE, historyFilterWhere(filters)] },
    _sum: { amount: true },
  });
  const summary: HistorySummary = { income: toKopecks(0), expense: toKopecks(0) };
  for (const row of rows) {
    const amount = toKopecks(row._sum.amount ?? 0);
    if (row.type === "income") summary.income = amount;
    else if (row.type === "expense") summary.expense = amount;
  }
  return summary;
}
