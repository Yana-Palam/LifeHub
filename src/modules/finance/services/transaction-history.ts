// Історія операцій (FIN-6, FIN-7, roadmap дні 16, 20): сторінка за курсором і фільтрами + підсумки
// її днів і всього відфільтрованого набору.
// Похідні підсумки не зберігаються — рахуються SQL-агрегацією щоразу (TECHNICAL_PLAN §15).
import { db, type Tx } from "@/shared/db";
import { subtract, ZERO_KOPECKS, type Kopecks } from "@/shared/money";

import {
  encodeHistoryCursor,
  HISTORY_PAGE_SIZE,
  type HistoryCursor,
  type HistoryFilters,
  type HistoryPage,
} from "../domain/transaction-history";
import {
  findHistoryItems,
  sumIncomeExpense,
  sumIncomeExpenseByDates,
} from "../repository/transaction-history-repository";

export interface HistoryOptions {
  /** Курсор останнього показаного запису; без нього — перша сторінка. */
  cursor?: HistoryCursor | null;
  /** Розмір сторінки (1–200); за замовчуванням — `HISTORY_PAGE_SIZE`. */
  limit?: number;
  /** Фільтри (день 20); без них — усі операції. Курсор має бути з того самого набору фільтрів. */
  filters?: HistoryFilters;
}

const MAX_LIMIT = 200;

/**
 * Сторінка історії від нових до старих (дата, далі id — спадно) серед операцій, що пройшли
 * фільтри, і підсумок кожного її дня (доходи − витрати тих самих операцій за весь день, без
 * переказів, BR-2). Перша сторінка (без курсора) ще має `summary` — доходи й витрати всього
 * відфільтрованого набору; наступні — `null`, клієнт тримає підсумок першої. `nextCursor` — `null`, якщо далі записів
 * немає: беремо на один запис більше, ніж показуємо.
 *
 * Лише читання, тож без власної транзакції БД: Prisma завантажує зв'язки рядка (рахунки,
 * категорію) паралельними запитами, а в інтерактивній транзакції вони йдуть одним з'єднанням
 * (pg попереджає, з pg@9 — помилка). Операція, збережена між двома запитами, щонайбільше
 * змінить підсумок дня до наступного оновлення сторінки.
 */
export async function listTransactionHistory(
  options: HistoryOptions = {},
  tx?: Tx,
): Promise<HistoryPage> {
  const limit = options.limit ?? HISTORY_PAGE_SIZE;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`Розмір сторінки має бути цілим 1–${MAX_LIMIT}, отримано: ${limit}`);
  }
  const client = tx ?? db;
  const filters = options.filters ?? {};
  const cursor = options.cursor ?? null;
  const loadSummary = () => (cursor ? Promise.resolve(null) : sumIncomeExpense(filters, client));
  // Без tx — паралельно; в інтерактивній транзакції запити йдуть одним з'єднанням — по черзі.
  const [rows, summary] = tx
    ? [await findHistoryItems(cursor, limit + 1, filters, client), await loadSummary()]
    : await Promise.all([findHistoryItems(cursor, limit + 1, filters, client), loadSummary()]);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    rows.length > limit && last ? encodeHistoryCursor({ date: last.date, id: last.id }) : null;

  const dates = [...new Set(items.map((item) => item.date))];
  const sums = await sumIncomeExpenseByDates(dates, filters, client);
  const dayTotals: Record<string, Kopecks> = {};
  for (const date of dates) {
    const day = sums.get(date);
    dayTotals[date] = day ? subtract(day.income, day.expense) : ZERO_KOPECKS;
  }
  return { items, dayTotals, nextCursor, summary };
}
