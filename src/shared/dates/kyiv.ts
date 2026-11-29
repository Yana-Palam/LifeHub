// Пояс застосунку — Europe/Kyiv (PRODUCT §8): «сьогодні» й дата події рахуються за київським
// годинником, незалежно від поясу сервера (Vercel працює в UTC) чи браузера.
import { TZDate } from "@date-fns/tz";

import { isoDateFromParts, type IsoDate } from "./iso-date";

export const KYIV_TIME_ZONE = "Europe/Kyiv";

/** Календарна дата моменту часу в Києві: `2026-03-28T22:30Z` → `"2026-03-29"`. */
export function toKyivDate(instant: Date): IsoDate {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("Некоректний момент часу (Invalid Date)");
  }
  const kyiv = new TZDate(instant.getTime(), KYIV_TIME_ZONE);
  return isoDateFromParts(kyiv.getFullYear(), kyiv.getMonth() + 1, kyiv.getDate());
}

/** Сьогоднішня дата в Києві. `now` — для тестів і однакового «зараз» у межах запиту. */
export function todayInKyiv(now: Date = new Date()): IsoDate {
  return toKyivDate(now);
}
