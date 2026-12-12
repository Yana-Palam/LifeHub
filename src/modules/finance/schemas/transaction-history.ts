// Zod-схеми історії (roadmap дні 16, 20): курсор і фільтри приходять від клієнта — не довіряємо.
import { z } from "zod";

import { isIsoDate, type IsoDate } from "@/shared/dates";

import {
  HISTORY_QUERY_MAX_LENGTH,
  HISTORY_SEARCH_PARAMS,
  parseHistoryCursor,
  type HistoryCursor,
  type HistoryFilters,
} from "../domain/transaction-history";
import { TRANSACTION_TYPES } from "../domain/transaction";

export const HISTORY_MESSAGES = {
  invalidCursor: "Не вдалося продовжити список — оновіть сторінку",
  invalidFilters: "Некоректні фільтри — оновіть сторінку",
} as const;

/** Курсор `"YYYY-MM-DD_uuid"` → `HistoryCursor`. */
export const historyCursorSchema = z
  .string({ error: HISTORY_MESSAGES.invalidCursor })
  .max(64, HISTORY_MESSAGES.invalidCursor)
  .transform((value, context): HistoryCursor => {
    const cursor = parseHistoryCursor(value);
    if (!cursor) {
      context.addIssue({ code: "custom", message: HISTORY_MESSAGES.invalidCursor });
      return z.NEVER;
    }
    return cursor;
  });

const message = { error: HISTORY_MESSAGES.invalidFilters };

/** Поля фільтрів окремо — для м'якого розбору URL, де невалідне поле просто ігнорується. */
const FILTER_FIELDS = {
  from: z
    .string(message)
    .refine(isIsoDate, message)
    .transform((value) => value as IsoDate),
  to: z
    .string(message)
    .refine(isIsoDate, message)
    .transform((value) => value as IsoDate),
  accountId: z.uuid(message).transform((value) => value.toLowerCase()),
  categoryId: z.uuid(message).transform((value) => value.toLowerCase()),
  type: z.enum(TRANSACTION_TYPES, message),
  // Порожній після обрізання — без пошуку.
  query: z
    .string(message)
    .trim()
    .max(HISTORY_QUERY_MAX_LENGTH, message)
    .transform((value) => (value === "" ? undefined : value)),
} satisfies Record<keyof HistoryFilters, z.ZodType>;

/** Період, де початок пізніше кінця, — не період. */
function isOrderedPeriod(filters: HistoryFilters): boolean {
  return !filters.from || !filters.to || filters.from <= filters.to;
}

/**
 * Фільтри з клієнта (Server Action наступної сторінки): клієнт надсилає те, що розібрав сервер,
 * тож невалідне значення — помилка, а не мовчазне ігнорування.
 */
export const historyFiltersSchema = z
  .strictObject(
    {
      from: FILTER_FIELDS.from.optional(),
      to: FILTER_FIELDS.to.optional(),
      accountId: FILTER_FIELDS.accountId.optional(),
      categoryId: FILTER_FIELDS.categoryId.optional(),
      type: FILTER_FIELDS.type.optional(),
      query: FILTER_FIELDS.query.optional(),
    },
    message,
  )
  .refine(isOrderedPeriod, message)
  .transform((filters): HistoryFilters => withoutEmpty(filters));

/** Прибирає ключі зі значенням `undefined` — фільтри порівнюються й серіалізуються однаково. */
function withoutEmpty(filters: HistoryFilters): HistoryFilters {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined),
  ) as HistoryFilters;
}

type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/**
 * Фільтри з параметрів URL `/finance` (`?from=…&to=…&account=…&category=…&type=…&q=…`).
 * Кожен параметр розбирається окремо: невалідний (дата, uuid, тип, задовгий запит) ігнорується, щоб
 * зіпсоване посилання не ламало сторінку; повторений параметр — береться перший. Період, де `from`
 * пізніше `to`, ігнорується цілком.
 */
export function parseHistorySearchParams(params: SearchParams): HistoryFilters {
  const filters: Record<string, unknown> = {};
  for (const key of Object.keys(FILTER_FIELDS) as (keyof HistoryFilters)[]) {
    const raw = params[HISTORY_SEARCH_PARAMS[key]];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value === undefined) continue;
    const parsed = FILTER_FIELDS[key].safeParse(value);
    if (parsed.success && parsed.data !== undefined) filters[key] = parsed.data;
  }
  const result = filters as HistoryFilters;
  if (!isOrderedPeriod(result)) {
    delete result.from;
    delete result.to;
  }
  return result;
}
