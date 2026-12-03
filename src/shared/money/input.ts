// Текст поля суми (`MoneyInput`, TECHNICAL_PLAN §4): форма зберігає рядок, а не число, —
// копійки з нього отримує лише Zod-схема через `parseUah`. Тут — чисте перетворення тексту
// для показу, без float.
import { formatUah } from "./format";
import type { Kopecks } from "./kopecks";
import { parseUah, type ParseUahOptions } from "./parse";

const CURRENCY_SUFFIX = /\s₴$/;
const MINUS_SIGNS = /^[-−]/;

/** Копійки → текст поля: `-123456` → `"−1 234,56"` (без «₴»: знак валюти показує поле). */
export function kopecksToMoneyInput(value: Kopecks): string {
  return formatUah(value).replace(CURRENCY_SUFFIX, "");
}

/**
 * Охайний вигляд введеної суми після виходу з поля: `"1234.5"` → `"1 234,50"`.
 * Некоректний або порожній текст повертається як є, щоб користувач бачив, що виправляти
 * (помилку показує схема форми).
 */
export function normalizeMoneyInput(text: string, options: ParseUahOptions = {}): string {
  const parsed = parseUah(text, options);
  return parsed.ok ? kopecksToMoneyInput(parsed.value) : text;
}

/**
 * Перемикає знак суми (кнопка «±»: на цифровій клавіатурі iOS немає мінуса).
 * `"1 234,56"` → `"−1 234,56"`, `"−5"` → `"5"`, `""` → `"−"`. Пробіли по краях прибираються.
 */
export function toggleMoneySign(text: string): string {
  const trimmed = text.trim();
  return MINUS_SIGNS.test(trimmed) ? trimmed.replace(MINUS_SIGNS, "") : `−${trimmed}`;
}
