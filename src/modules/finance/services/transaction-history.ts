// Історія операцій (FIN-6, roadmap день 16): сторінка за курсором + підсумки її днів.
// Похідні підсумки не зберігаються — рахуються SQL-агрегацією щоразу (TECHNICAL_PLAN §15).
import { db, type Tx } from "@/shared/db";
import { subtract, ZERO_KOPECKS, type Kopecks } from "@/shared/money";

import {
  encodeHistoryCursor,
  HISTORY_PAGE_SIZE,
  type HistoryCursor,
  type HistoryPage,
} from "../domain/transaction-history";
import {
  findHistoryItems,
  sumIncomeExpenseByDates,
} from "../repository/transaction-history-repository";

export interface HistoryOptions {
  /** Курсор останнього показаного запису; без нього — перша сторінка. */
  cursor?: HistoryCursor | null;
  /** Розмір сторінки (1–200); за замовчуванням — `HISTORY_PAGE_SIZE`. */
  limit?: number;
}

const MAX_LIMIT = 200;

/**
 * Сторінка історії від нових до старих (дата, далі id — спадно) і підсумок кожного її дня
 * (доходи − витрати за весь день, без переказів, BR-2). `nextCursor` — `null`, якщо далі записів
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
  const rows = await findHistoryItems(options.cursor ?? null, limit + 1, client);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    rows.length > limit && last ? encodeHistoryCursor({ date: last.date, id: last.id }) : null;

  const dates = [...new Set(items.map((item) => item.date))];
  const sums = await sumIncomeExpenseByDates(dates, client);
  const dayTotals: Record<string, Kopecks> = {};
  for (const date of dates) {
    const day = sums.get(date);
    dayTotals[date] = day ? subtract(day.income, day.expense) : ZERO_KOPECKS;
  }
  return { items, dayTotals, nextCursor };
}
