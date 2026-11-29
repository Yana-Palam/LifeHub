// Перетворення для колонок PostgreSQL `DATE` (Prisma `@db.Date`, TECHNICAL_PLAN §6).
// Prisma передає й повертає `DATE` як `Date` опівночі UTC того самого календарного дня.
import { isoDateFromParts, isoDateParts, type IsoDate } from "./iso-date";

/** `"2026-12-31"` → `Date` 2026-12-31T00:00:00.000Z — значення для поля `@db.Date`. */
export function toDbDate(date: IsoDate): Date {
  const { year, month, day } = isoDateParts(date);
  const result = new Date(0);
  result.setUTCFullYear(year, month - 1, day);
  return result;
}

/** Значення поля `@db.Date` → `IsoDate`. Не північ UTC — не `DATE` з Prisma, тому `RangeError`. */
export function fromDbDate(value: Date): IsoDate {
  if (Number.isNaN(value.getTime())) {
    throw new RangeError("Некоректна дата з БД (Invalid Date)");
  }
  if (
    value.getUTCHours() !== 0 ||
    value.getUTCMinutes() !== 0 ||
    value.getUTCSeconds() !== 0 ||
    value.getUTCMilliseconds() !== 0
  ) {
    throw new RangeError(`Очікувалась дата опівночі UTC (DATE), отримано: ${value.toISOString()}`);
  }
  return isoDateFromParts(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}
