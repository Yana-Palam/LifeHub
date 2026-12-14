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

/** Назви днів тижня; індекс — `getUTCDay()` (0 — неділя). Апостроф — `ʼ`, як у макетах. */
const WEEKDAY_NAMES = [
  "Неділя",
  "Понеділок",
  "Вівторок",
  "Середа",
  "Четвер",
  "Пʼятниця",
  "Субота",
] as const;

/** Місяці в родовому відмінку («24 листопада»); індекс — місяць − 1. */
const MONTH_GENITIVE_NAMES = [
  "січня",
  "лютого",
  "березня",
  "квітня",
  "травня",
  "червня",
  "липня",
  "серпня",
  "вересня",
  "жовтня",
  "листопада",
  "грудня",
] as const;

/** Місяці в називному відмінку («Листопад 2026»); індекс — місяць − 1. */
const MONTH_NAMES = [
  "Січень",
  "Лютий",
  "Березень",
  "Квітень",
  "Травень",
  "Червень",
  "Липень",
  "Серпень",
  "Вересень",
  "Жовтень",
  "Листопад",
  "Грудень",
] as const;

/** Місяць і рік дати: `"2026-11-24"` → `"Листопад 2026"` (чип періоду історії, DESIGN.md §7). */
export function formatMonthYear(date: IsoDate): string {
  const { year, month } = isoDateParts(date);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** Назва місяця з малої літери: `"2026-11-24"` → `"листопад"` (підписи «Доходи · листопад», Dashboard). */
export function formatMonthName(date: IsoDate): string {
  return MONTH_NAMES[isoDateParts(date).month - 1].toLowerCase();
}

/** День тижня, число й місяць: `"2026-11-24"` → `"Вівторок, 24 листопада"` (шапка Dashboard). */
export function formatWeekdayDate(date: IsoDate): string {
  const { month, day } = isoDateParts(date);
  return `${weekdayName(date)}, ${day} ${MONTH_GENITIVE_NAMES[month - 1]}`;
}

/** Назва дня тижня дати (календарна дата без часу — у UTC). */
function weekdayName(date: IsoDate): string {
  const { year, month, day } = isoDateParts(date);
  const weekday = new Date(0);
  weekday.setUTCFullYear(year, month - 1, day);
  return WEEKDAY_NAMES[weekday.getUTCDay()];
}

/** Різниця в днях `date − today` (календарні дати без часу — арифметика в UTC). */
function daysBetween(today: IsoDate, date: IsoDate): number {
  const toUtc = (value: IsoDate) => {
    const { year, month, day } = isoDateParts(value);
    const result = new Date(0);
    result.setUTCFullYear(year, month - 1, day);
    return result.getTime();
  };
  return Math.round((toUtc(date) - toUtc(today)) / 86_400_000);
}

/**
 * Заголовок дня в списках (історія операцій, DESIGN.md §7): «Сьогодні, 24 листопада»,
 * «Вчора, 23 листопада», «Завтра, 25 листопада», інакше «Пʼятниця, 20 листопада». Рік
 * дописується, якщо він не збігається з роком `today`: «Пʼятниця, 20 листопада 2025».
 * `today` — сьогодні за Києвом (`todayInKyiv()`), щоб сервер і клієнт показували однаково.
 */
export function formatDayHeading(date: IsoDate, today: IsoDate): string {
  const { year, month, day } = isoDateParts(date);
  const offset = daysBetween(today, date);
  let prefix: string;
  if (offset === 0) prefix = "Сьогодні";
  else if (offset === -1) prefix = "Вчора";
  else if (offset === 1) prefix = "Завтра";
  else prefix = weekdayName(date);
  const sameYear = isoDateParts(today).year === year;
  return `${prefix}, ${day} ${MONTH_GENITIVE_NAMES[month - 1]}${sameYear ? "" : ` ${year}`}`;
}
