// Календарна дата події — рядок `YYYY-MM-DD` без часу й поясу (TECHNICAL_PLAN §6, PRODUCT §8).
// Перевірка календаря — чистою арифметикою, без `Date`, щоб не залежати від поясу процесу.

declare const isoDateBrand: unique symbol;

/**
 * Дата `YYYY-MM-DD`, гарантовано існуюча (рік 1000–9999). Створюється лише функціями модуля
 * (`parseIsoDate`, `toIsoDate`…), не через `as IsoDate`. Результат поза 1000–9999 — `RangeError`. Рядки цього типу коректно
 * порівнюються як текст: `a < b` ⇔ дата `a` раніша.
 */
export type IsoDate = string & { readonly [isoDateBrand]: true };

export type DateErrorCode = "empty" | "invalid_format" | "invalid_date";

export type ParseDateResult =
  { ok: true; value: IsoDate } | { ok: false; code: DateErrorCode; message: string };

export const DATE_MESSAGES: Readonly<Record<DateErrorCode, string>> = {
  empty: "Вкажіть дату",
  invalid_format: "Некоректна дата",
  invalid_date: "Такої дати не існує",
};

export const MIN_YEAR = 1000;
export const MAX_YEAR = 9999;

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Кількість днів у місяці (`month` 1–12). */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= MIN_YEAR &&
    year <= MAX_YEAR &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

/** Складає `IsoDate` з частин; неіснуюча дата — `RangeError` (помилка програміста). */
export function isoDateFromParts(year: number, month: number, day: number): IsoDate {
  if (!isValidCalendarDate(year, month, day)) {
    throw new RangeError(`Неіснуюча дата: ${year}-${month}-${day}`);
  }
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` as IsoDate;
}

/**
 * Розкладає `IsoDate` на рік, місяць (1–12) і день. Перевіряє й календар: значення, що обійшло
 * бренд через `as IsoDate` («2026-02-30»), дає `RangeError`, а не тихо «перекочує» в березень.
 */
export function isoDateParts(date: IsoDate): { year: number; month: number; day: number } {
  const match = ISO_PATTERN.exec(date);
  const parts = match && {
    year: Number.parseInt(match[1], 10),
    month: Number.parseInt(match[2], 10),
    day: Number.parseInt(match[3], 10),
  };
  if (!parts || !isValidCalendarDate(parts.year, parts.month, parts.day)) {
    throw new RangeError(`Некоректна дата YYYY-MM-DD: ${date}`);
  }
  return parts;
}

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string") return false;
  const match = ISO_PATTERN.exec(value);
  if (!match) return false;
  return isValidCalendarDate(
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10),
    Number.parseInt(match[3], 10),
  );
}

/** Перетворює рядок на `IsoDate`; некоректний — `RangeError` (для даних, яким довіряємо). */
export function toIsoDate(value: string): IsoDate {
  if (!isIsoDate(value)) throw new RangeError(`Некоректна дата YYYY-MM-DD: ${value}`);
  return value;
}

export function dateError(code: DateErrorCode, message = DATE_MESSAGES[code]): ParseDateResult {
  return { ok: false, code, message };
}

/**
 * Розбирає рядок `YYYY-MM-DD` (значення `<input type="date">`, параметри URL, дані API)
 * з помилкою для поля форми. Пробіли по краях ігноруються.
 */
export function parseIsoDate(input: string): ParseDateResult {
  const text = input.trim();
  if (text === "") return dateError("empty");
  if (!ISO_PATTERN.test(text)) return dateError("invalid_format");
  return isIsoDate(text) ? { ok: true, value: text } : dateError("invalid_date");
}
