// Формат дат інтерфейсу — `ДД.ММ.РРРР` (PRODUCT §8, AGENTS.md).
import {
  dateError,
  isoDateParts,
  isValidCalendarDate,
  type IsoDate,
  type ParseDateResult,
} from "./iso-date";

/** `"2026-12-31"` → `"31.12.2026"`. */
export function formatDate(date: IsoDate): string {
  const { year, month, day } = isoDateParts(date);
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`;
}

/** Повідомлення з підказкою формату — для полів, де дату вводять текстом. */
export const INVALID_DISPLAY_FORMAT_MESSAGE = "Некоректна дата. Формат: ДД.ММ.РРРР";

/** День і місяць — 1–2 цифри, рік — 4 цифри. */
const DISPLAY_PATTERN = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;

/**
 * Розбирає дату, введену як `ДД.ММ.РРРР` (`"31.12.2026"`, `"1.2.2026"`), у `IsoDate`.
 * Пробіли по краях ігноруються; неіснуюча дата (`31.02.2026`) — помилка `invalid_date`.
 */
export function parseDisplayDate(input: string): ParseDateResult {
  const text = input.trim();
  if (text === "") return dateError("empty");
  const match = DISPLAY_PATTERN.exec(text);
  if (!match) return dateError("invalid_format", INVALID_DISPLAY_FORMAT_MESSAGE);
  const day = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const year = Number.parseInt(match[3], 10);
  if (!isValidCalendarDate(year, month, day)) return dateError("invalid_date");
  const value =
    `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` as IsoDate;
  return { ok: true, value };
}
