import { describe, expect, it } from "vitest";

import {
  DATE_MESSAGES,
  formatDate,
  formatDayHeading,
  formatMonthName,
  formatMonthYear,
  formatWeekdayDate,
  INVALID_DISPLAY_FORMAT_MESSAGE,
  parseDisplayDate,
  toIsoDate,
} from "@/shared/dates";

describe("formatMonthYear", () => {
  it.each([
    ["2026-11-24", "Листопад 2026"],
    ["2027-01-01", "Січень 2027"],
    ["2026-12-31", "Грудень 2026"],
  ])("%s → %s", (date, expected) => {
    expect(formatMonthYear(toIsoDate(date))).toBe(expected);
  });
});

describe("formatMonthName", () => {
  it.each([
    ["2026-11-24", "листопад"],
    ["2027-01-01", "січень"],
    ["2026-12-31", "грудень"],
  ])("%s → %s", (date, expected) => {
    expect(formatMonthName(toIsoDate(date))).toBe(expected);
  });
});

describe("formatWeekdayDate", () => {
  it.each([
    ["2026-11-24", "Вівторок, 24 листопада"],
    ["2026-12-13", "Неділя, 13 грудня"],
    ["2026-11-20", "Пʼятниця, 20 листопада"],
    ["2027-01-01", "Пʼятниця, 1 січня"],
    ["2028-02-29", "Вівторок, 29 лютого"],
  ])("%s → %s", (date, expected) => {
    expect(formatWeekdayDate(toIsoDate(date))).toBe(expected);
  });
});

describe("formatDate", () => {
  it.each([
    ["2026-12-31", "31.12.2026"],
    ["2026-03-09", "09.03.2026"],
    ["2028-02-29", "29.02.2028"],
    ["1000-01-01", "01.01.1000"],
  ])("%s → %s", (date, expected) => {
    expect(formatDate(toIsoDate(date))).toBe(expected);
  });
});

describe("parseDisplayDate", () => {
  it.each([
    ["31.12.2026", "2026-12-31"],
    ["09.03.2026", "2026-03-09"],
    ["9.3.2026", "2026-03-09"],
    [" 29.02.2028 ", "2028-02-29"],
  ])("%j → %s", (input, expected) => {
    expect(parseDisplayDate(input)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ["", "empty"],
    ["  ", "empty"],
    ["2026-12-31", "invalid_format"],
    ["31/12/2026", "invalid_format"],
    ["31.12.26", "invalid_format"],
    ["031.12.2026", "invalid_format"],
    ["31.12.2026 10:00", "invalid_format"],
    ["29.02.2026", "invalid_date"],
    ["29.02.2100", "invalid_date"],
    ["31.04.2026", "invalid_date"],
    ["00.01.2026", "invalid_date"],
    ["01.13.2026", "invalid_date"],
    ["01.01.0999", "invalid_date"],
  ] as const)("%j → %s", (input, code) => {
    const message =
      code === "invalid_format" ? INVALID_DISPLAY_FORMAT_MESSAGE : DATE_MESSAGES[code];
    expect(parseDisplayDate(input)).toEqual({ ok: false, code, message });
  });

  it.each(["2026-01-01", "2028-02-29", "2026-12-31"])(
    "parseDisplayDate(formatDate(%s))",
    (date) => {
      const iso = toIsoDate(date);
      expect(parseDisplayDate(formatDate(iso))).toEqual({ ok: true, value: iso });
    },
  );
});

describe("formatDayHeading", () => {
  const today = toIsoDate("2026-11-24"); // вівторок

  it.each([
    ["2026-11-24", "Сьогодні, 24 листопада"],
    ["2026-11-23", "Вчора, 23 листопада"],
    ["2026-11-25", "Завтра, 25 листопада"],
    ["2026-11-20", "Пʼятниця, 20 листопада"],
    ["2026-11-22", "Неділя, 22 листопада"],
    ["2026-11-16", "Понеділок, 16 листопада"],
    ["2026-11-17", "Вівторок, 17 листопада"],
    ["2026-11-18", "Середа, 18 листопада"],
    ["2026-11-19", "Четвер, 19 листопада"],
    ["2026-11-21", "Субота, 21 листопада"],
    ["2026-12-31", "Четвер, 31 грудня"],
    ["2026-01-01", "Четвер, 1 січня"],
    ["2025-11-20", "Четвер, 20 листопада 2025"],
    ["2027-03-01", "Понеділок, 1 березня 2027"],
  ])("%s → %s", (date, expected) => {
    expect(formatDayHeading(toIsoDate(date), today)).toBe(expected);
  });

  it("«Вчора» і «Завтра» через межу року — з роком", () => {
    expect(formatDayHeading(toIsoDate("2025-12-31"), toIsoDate("2026-01-01"))).toBe(
      "Вчора, 31 грудня 2025",
    );
    expect(formatDayHeading(toIsoDate("2027-01-01"), toIsoDate("2026-12-31"))).toBe(
      "Завтра, 1 січня 2027",
    );
  });

  it("усі місяці — у родовому відмінку", () => {
    const months = Array.from({ length: 12 }, (_, index) =>
      formatDayHeading(toIsoDate(`2026-${String(index + 1).padStart(2, "0")}-10`), today)
        .split(" ")
        .at(-1),
    );
    expect(months).toEqual([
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
    ]);
  });
});
