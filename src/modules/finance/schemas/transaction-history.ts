// Zod-схема запиту сторінки історії (roadmap день 16): курсор приходить від клієнта — не довіряємо.
import { z } from "zod";

import { parseHistoryCursor, type HistoryCursor } from "../domain/transaction-history";

export const HISTORY_MESSAGES = {
  invalidCursor: "Не вдалося продовжити список — оновіть сторінку",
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
