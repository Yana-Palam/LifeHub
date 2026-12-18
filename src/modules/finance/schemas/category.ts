// Zod-схеми категорії (TECHNICAL_PLAN §10) — одне джерело правил для форми й сервера (день 11).
// Без серверних залежностей: можна імпортувати в клієнтському компоненті форми.
import { z } from "zod";

import { normalizeApostrophes } from "@/shared/lib/apostrophe";

import { CATEGORY_KINDS, CATEGORY_NAME_MAX_LENGTH } from "../domain/category";

export const CATEGORY_MESSAGES = {
  nameRequired: "Введіть назву категорії",
  nameTooLong: `Не більше ${CATEGORY_NAME_MAX_LENGTH} символів`,
  kindRequired: "Оберіть тип категорії",
  invalidId: "Категорію не знайдено",
  invalidParent: "Оберіть батьківську категорію",
} as const;

/**
 * Назва: пробільні символи по краях (зокрема нерозривні) обрізаються; 1–100 символів; апострофи
 * `'` і `’` приводяться до `ʼ` (PRODUCT Q15), тож «Здоров'я» і «Здоровʼя» — та сама назва.
 */
export const categoryNameSchema = z
  .string({ error: CATEGORY_MESSAGES.nameRequired })
  .trim()
  .min(1, CATEGORY_MESSAGES.nameRequired)
  .max(CATEGORY_NAME_MAX_LENGTH, CATEGORY_MESSAGES.nameTooLong)
  .transform(normalizeApostrophes);

export const categoryKindSchema = z.enum(CATEGORY_KINDS, {
  error: CATEGORY_MESSAGES.kindRequired,
});

export const categoryIdSchema = z.uuid({ error: CATEGORY_MESSAGES.invalidId });

/**
 * Батьківська категорія: UUID або порожній рядок / відсутнє поле — категорія верхнього рівня
 * (`<select>` форми дає "" для варіанта «Немає»). На виході — `string | null`.
 */
export const categoryParentIdSchema = z
  .string({ error: CATEGORY_MESSAGES.invalidParent })
  .nullish()
  .transform((value, context): string | null => {
    if (value === undefined || value === null || value.trim() === "") return null;
    if (!categoryIdSchema.safeParse(value.trim()).success) {
      context.addIssue({ code: "custom", message: CATEGORY_MESSAGES.invalidParent });
      return z.NEVER;
    }
    return value.trim();
  });

/** Створення категорії чи підкатегорії (FIN-5). Тип підкатегорії має збігатися з батьком. */
export const categoryCreateSchema = z.object({
  name: categoryNameSchema,
  kind: categoryKindSchema,
  parentId: categoryParentIdSchema,
});

/** Редагування — лише перейменування (тип і батька не змінюють, PRODUCT Q13). */
export const categoryRenameSchema = z.object({
  name: categoryNameSchema,
});

/** Значення полів форми створення (рядки). */
export type CategoryCreateFormValues = z.input<typeof categoryCreateSchema>;
/** Розібраний ввід створення, який приймає сервіс. */
export type CategoryCreateInput = z.output<typeof categoryCreateSchema>;
export type CategoryRenameFormValues = z.input<typeof categoryRenameSchema>;
export type CategoryRenameInput = z.output<typeof categoryRenameSchema>;
