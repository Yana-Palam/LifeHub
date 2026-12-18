// Zod-схеми рахунку (TECHNICAL_PLAN §10) — одне джерело правил для форми (день 10) і сервера.
// Без серверних залежностей: можна імпортувати в клієнтському компоненті форми.
// Ввід форми — рядки; на виході — `Kopecks` і `IsoDate`.
import { z } from "zod";

import { parseIsoDate, type IsoDate } from "@/shared/dates";
import { normalizeApostrophes } from "@/shared/lib/apostrophe";
import { parseUah, type Kopecks } from "@/shared/money";

import { ACCOUNT_KINDS, ACCOUNT_NAME_MAX_LENGTH } from "../domain/account";

export const ACCOUNT_MESSAGES = {
  nameRequired: "Введіть назву рахунку",
  nameTooLong: `Не більше ${ACCOUNT_NAME_MAX_LENGTH} символів`,
  kindRequired: "Оберіть тип рахунку",
  invalidId: "Рахунок не знайдено",
} as const;

/**
 * Назва: пробільні символи по краях (зокрема нерозривні) обрізаються; 1–100 символів; апострофи
 * `'` і `’` приводяться до `ʼ` (PRODUCT Q15), тож «Здоров'я» і «Здоровʼя» — та сама назва.
 */
export const accountNameSchema = z
  .string({ error: ACCOUNT_MESSAGES.nameRequired })
  .trim()
  .min(1, ACCOUNT_MESSAGES.nameRequired)
  .max(ACCOUNT_NAME_MAX_LENGTH, ACCOUNT_MESSAGES.nameTooLong)
  .transform(normalizeApostrophes);

export const accountKindSchema = z.enum(ACCOUNT_KINDS, { error: ACCOUNT_MESSAGES.kindRequired });

/**
 * Початковий баланс у гривнях («1 234,56», «-500») → копійки через `parseUah`.
 * Нуль і від'ємні значення дозволені (A2, Q9); модуль ≤ 10 000 000 ₴.
 */
export const openingBalanceSchema = z
  .string({ error: "Введіть суму" })
  .transform((value, context): Kopecks => {
    const parsed = parseUah(value, { allowNegative: true });
    if (!parsed.ok) {
      context.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    return parsed.value;
  });

/**
 * Дата початкового балансу `YYYY-MM-DD` (значення `<input type="date">`) → `IsoDate`.
 * Порожнє значення або відсутнє поле — `undefined`: сервіс підставить «сьогодні» за Києвом.
 */
export const openingDateSchema = z
  .string({ error: "Некоректна дата" })
  .optional()
  .transform((value, context): IsoDate | undefined => {
    if (value === undefined || value.trim() === "") return undefined;
    const parsed = parseIsoDate(value);
    if (!parsed.ok) {
      context.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    return parsed.value;
  });

/** Створення й редагування рахунку — та сама форма й ті самі поля (FIN-1, FIN-2). */
export const accountInputSchema = z.object({
  name: accountNameSchema,
  kind: accountKindSchema,
  openingBalance: openingBalanceSchema,
  openingDate: openingDateSchema,
});

export const accountIdSchema = z.uuid({ error: ACCOUNT_MESSAGES.invalidId });

/** Значення полів форми (рядки). */
export type AccountFormValues = z.input<typeof accountInputSchema>;
/** Розібраний ввід, який приймає сервіс. */
export type AccountInput = z.output<typeof accountInputSchema>;
