// Історія операцій — типи й чисті правила без I/O (FIN-6, roadmap день 16; TECHNICAL_PLAN §15).
// Порядок — від нових до старих: дата спадно, у межах дня — id спадно (uuid v7 від Prisma Client росте з часом
// внесення). Пагінація — курсором «дата + id» останнього показаного запису, без OFFSET.
import { formatDate, formatMonthYear, isIsoDate, monthBounds, type IsoDate } from "@/shared/dates";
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

/**
 * Фільтри історії (FIN-7, roadmap день 20); не задане поле — без обмеження. Стан живе в URL
 * (`historyFiltersToSearchParams` / `parseHistorySearchParams`).
 */
export interface HistoryFilters {
  /** Перша дата періоду включно. */
  from?: IsoDate;
  /** Остання дата періоду включно. */
  to?: IsoDate;
  /** Рахунок: доходи й витрати на ньому і перекази в обидва боки («звідки» або «куди»). */
  accountId?: string;
  /** Категорія; батьківська включає свої підкатегорії (PRODUCT §10.2). Переказів не буває. */
  categoryId?: string;
  type?: TransactionType;
  /** Текст в описі — без урахування регістру й знака апострофа; обрізаний, непорожній. */
  query?: string;
}

/** Найдовший пошуковий запит (символів). */
export const HISTORY_QUERY_MAX_LENGTH = 100;

/** Параметри URL сторінки `/finance` для кожного фільтра. */
export const HISTORY_SEARCH_PARAMS = {
  from: "from",
  to: "to",
  accountId: "account",
  categoryId: "category",
  type: "type",
  query: "q",
} as const satisfies Record<keyof HistoryFilters, string>;

/** Чи задано хоч один фільтр. */
export function hasActiveFilters(filters: HistoryFilters): boolean {
  return Object.values(filters).some((value) => value !== undefined);
}

/** Фільтри → параметри URL у сталому порядку; порожні не пишуться. */
export function historyFiltersToSearchParams(filters: HistoryFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(HISTORY_SEARCH_PARAMS) as (keyof HistoryFilters)[]) {
    const value = filters[key];
    if (value !== undefined && value !== "") params.set(HISTORY_SEARCH_PARAMS[key], value);
  }
  return params;
}

/**
 * Підпис чипа періоду: цілий календарний місяць — «Листопад 2026», один день — «24.11.2026»,
 * інакше «01.11.2026 – 15.11.2026», лише початок — «з 01.11.2026», лише кінець — «по …».
 * Період не задано — `null` (увесь час).
 */
export function formatHistoryPeriod({
  from,
  to,
}: Pick<HistoryFilters, "from" | "to">): string | null {
  if (from && to) {
    const month = monthBounds(from);
    if (month.start === from && month.end === to) return formatMonthYear(from);
    return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
  }
  if (from) return `з ${formatDate(from)}`;
  if (to) return `по ${formatDate(to)}`;
  return null;
}

/** Доходи й витрати відфільтрованих операцій за весь набір (не сторінку), без переказів (BR-2). */
export interface HistorySummary {
  income: Kopecks;
  expense: Kopecks;
}

/** Сторінка історії — серіалізується з Server Action, тож лише прості об'єкти. */
export interface HistoryPage {
  items: HistoryItem[];
  /**
   * Підсумок дня для кожної дати сторінки: доходи − витрати за **весь** день (і за межами
   * сторінки) серед операцій, що пройшли фільтри, без переказів (BR-2).
   */
  dayTotals: Record<string, Kopecks>;
  /** Курсор наступної сторінки; `null` — записів більше немає. */
  nextCursor: string | null;
  /** Підсумок усіх відфільтрованих операцій — лише на першій сторінці (без курсора), далі `null`. */
  summary: HistorySummary | null;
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
