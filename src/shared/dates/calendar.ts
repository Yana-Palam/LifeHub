// Межі календарного місяця й тижня (пн–нд) для дат `YYYY-MM-DD` (PRODUCT §8, TECHNICAL_PLAN §6).
// Календарна дата не має часу, тож арифметика ведеться в UTC — переходи на літній/зимовий час
// її не зачіпають. Пояс Europe/Kyiv потрібен лише для «сьогодні» (див. ./kyiv.ts).
import { TZDate } from "@date-fns/tz";
import { addDays as addDaysFns, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "date-fns";

import { isoDateFromParts, isoDateParts, type IsoDate } from "./iso-date";

/** Період з межами включно: `start ≤ дата ≤ end`. */
export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

/** Тиждень меню й звітів починається в понеділок (PRODUCT §8). */
const WEEK_STARTS_ON = 1;

function toUtcDate(date: IsoDate): TZDate {
  const { year, month, day } = isoDateParts(date);
  return new TZDate(year, month - 1, day, "UTC");
}

function fromUtcDate(date: Date): IsoDate {
  // getUTC* — однаково для TZDate("UTC") і звичайного Date, незалежно від поясу процесу.
  return isoDateFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Найбільший зсув — понад 9000 років; більший не має сенсу й виходить за межі `IsoDate`. */
const MAX_DAYS_SHIFT = 3_300_000;

/** Зсув на `days` календарних днів (від'ємний — назад). Вихід за роки 1000–9999 — `RangeError`. */
export function addDays(date: IsoDate, days: number): IsoDate {
  if (!Number.isSafeInteger(days) || Math.abs(days) > MAX_DAYS_SHIFT) {
    throw new RangeError(
      `Кількість днів має бути цілим числом до ${MAX_DAYS_SHIFT}, отримано: ${days}`,
    );
  }
  return fromUtcDate(addDaysFns(toUtcDate(date), days));
}

/** Календарний місяць, що містить дату: з 1-го по останній день. */
export function monthBounds(date: IsoDate): DateRange {
  const utc = toUtcDate(date);
  return { start: fromUtcDate(startOfMonth(utc)), end: fromUtcDate(endOfMonth(utc)) };
}

/**
 * Тиждень (понеділок–неділя), що містить дату; може переходити через межу місяця й року.
 * На самих краях діапазону `IsoDate` (тиждень 01.01.1000 чи 31.12.9999) — `RangeError`.
 */
export function weekBounds(date: IsoDate): DateRange {
  const utc = toUtcDate(date);
  return {
    start: fromUtcDate(startOfWeek(utc, { weekStartsOn: WEEK_STARTS_ON })),
    end: fromUtcDate(endOfWeek(utc, { weekStartsOn: WEEK_STARTS_ON })),
  };
}

/** Чи належить дата періоду (межі включно). */
export function isWithinRange(date: IsoDate, range: DateRange): boolean {
  return range.start <= date && date <= range.end;
}
