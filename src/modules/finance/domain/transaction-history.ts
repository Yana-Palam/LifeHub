// Історія операцій — типи й чисті правила без I/O (FIN-6, roadmap день 16; TECHNICAL_PLAN §15).
// Порядок — від нових до старих: дата спадно, у межах дня — id спадно (uuid v7 від Prisma Client росте з часом
// внесення). Пагінація — курсором «дата + id» останнього показаного запису, без OFFSET.
import { isIsoDate, type IsoDate } from "@/shared/dates";
import { negate, type Kopecks } from "@/shared/money";

import type { TransactionType } from "./transaction";

/** Скільки операцій на сторінці історії (TECHNICAL_PLAN §15). */
export const HISTORY_PAGE_SIZE = 50;

/** Рядок історії: операція з назвами рахунків і категорії — архівні теж (BR-15). */
export interface HistoryItem {
  id: string;
  type: TransactionType;
  /** Завжди > 0 (BR-12); знак для показу — `signedHistoryAmount`. */
  amount: Kopecks;
  date: IsoDate;
  description: string | null;
  account: { id: string; name: string };
  /** Рахунок «куди» — лише для переказу. */
  toAccount: { id: string; name: string } | null;
  /** Категорія доходу/витрати; для підкатегорії — з назвою батька (PRODUCT Q16). */
  category: { id: string; name: string; parentId: string | null; parentName: string | null } | null;
}

/** Позиція в історії: дата й id останнього показаного запису. */
export interface HistoryCursor {
  date: IsoDate;
  id: string;
}

/** Сторінка історії — серіалізується з Server Action, тож лише прості об'єкти. */
export interface HistoryPage {
  items: HistoryItem[];
  /**
   * Підсумок дня для кожної дати сторінки: доходи − витрати за **весь** день (і за межами
   * сторінки), без переказів (BR-2).
   */
  dayTotals: Record<string, Kopecks>;
  /** Курсор наступної сторінки; `null` — записів більше немає. */
  nextCursor: string | null;
}

/** Група історії: один день і його операції в порядку списку. */
export interface HistoryDayGroup {
  date: IsoDate;
  items: HistoryItem[];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CURSOR_SEPARATOR = "_";

/** Курсор у рядок для клієнта: `"2026-12-08_0192…"`. */
export function encodeHistoryCursor(cursor: HistoryCursor): string {
  return `${cursor.date}${CURSOR_SEPARATOR}${cursor.id}`;
}

/** Розбирає рядок курсора; некоректний (дата, uuid, формат) — `null`. */
export function parseHistoryCursor(value: string): HistoryCursor | null {
  const [date, id, ...rest] = value.split(CURSOR_SEPARATOR);
  if (rest.length > 0 || date === undefined || id === undefined) return null;
  if (!isIsoDate(date) || !UUID_PATTERN.test(id)) return null;
  return { date, id };
}

/**
 * Групує операції за датою, зберігаючи порядок списку. Операції однієї дати, що стоять поруч
 * (зокрема з різних сторінок), — одна група.
 */
export function groupHistoryByDate(items: readonly HistoryItem[]): HistoryDayGroup[] {
  const groups: HistoryDayGroup[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, items: [item] });
  }
  return groups;
}

/**
 * Додає сторінку до вже показаних операцій: записи з уже наявним id пропускаються (повторне
 * підвантаження тієї самої сторінки не дублює рядки).
 */
export function appendHistoryItems(
  current: readonly HistoryItem[],
  next: readonly HistoryItem[],
): HistoryItem[] {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id))];
}

/** Сума зі знаком для показу: витрата — від'ємна, дохід — додатна, переказ — без знака. */
export function signedHistoryAmount(item: Pick<HistoryItem, "type" | "amount">): Kopecks {
  return item.type === "expense" ? negate(item.amount) : item.amount;
}
