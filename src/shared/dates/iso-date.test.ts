import { describe, expect, it } from "vitest";

import {
  DATE_MESSAGES,
  daysInMonth,
  isIsoDate,
  isLeapYear,
  isoDateFromParts,
  isoDateParts,
  parseIsoDate,
  toIsoDate,
  type IsoDate,
} from "@/shared/dates";

describe("isLeapYear / daysInMonth", () => {
  it.each([
    [2024, true],
    [2026, false],
    [2028, true],
    [2000, true],
    [1900, false],
    [2100, false],
  ])("%i високосний: %s", (year, expected) => {
    expect(isLeapYear(year)).toBe(expected);
  });

  it.each([
    [2026, 1, 31],
    [2026, 2, 28],
    [2028, 2, 29],
    [2100, 2, 28],
    [2000, 2, 29],
    [2026, 4, 30],
    [2026, 6, 30],
    [2026, 9, 30],
    [2026, 11, 30],
    [2026, 12, 31],
  ])("%i-%i має %i днів", (year, month, days) => {
    expect(daysInMonth(year, month)).toBe(days);
  });
});

describe("isIsoDate", () => {
  it.each(["2026-01-01", "2026-12-31", "2028-02-29", "2000-02-29", "1000-01-01", "9999-12-31"])(
    "%s — дата",
    (value) => {
      expect(isIsoDate(value)).toBe(true);
    },
  );

  it.each([
    "2026-02-29",
    "2100-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-01-32",
    "0999-12-31",
    "2026-1-1",
    "26-01-01",
    "2026/01/01",
    "2026-01-01T00:00:00Z",
    " 2026-01-01",
    "",
    "сьогодні",
  ])("%j — не дата", (value) => {
    expect(isIsoDate(value)).toBe(false);
  });

  it("не рядок — не дата", () => {
    expect(isIsoDate(new Date())).toBe(false);
    expect(isIsoDate(20260101)).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });
});

describe("toIsoDate / isoDateFromParts / isoDateParts", () => {
  it("повертає ту саму дату", () => {
    expect(toIsoDate("2026-03-29")).toBe("2026-03-29");
  });

  it("некоректна дата — RangeError", () => {
    expect(() => toIsoDate("2026-02-29")).toThrow(RangeError);
    expect(() => isoDateFromParts(2026, 2, 29)).toThrow(RangeError);
    expect(() => isoDateFromParts(2026, 1, 1.5)).toThrow(RangeError);
  });

  it("isoDateParts не приймає дату, що обійшла бренд (as IsoDate)", () => {
    expect(() => isoDateParts("2026-02-30" as IsoDate)).toThrow(RangeError);
    expect(() => isoDateParts("31.12.2026" as IsoDate)).toThrow(RangeError);
  });

  it("складає й розкладає з ведучими нулями", () => {
    expect(isoDateFromParts(2026, 3, 9)).toBe("2026-03-09");
    expect(isoDateParts(toIsoDate("2026-03-09"))).toEqual({ year: 2026, month: 3, day: 9 });
  });
});

describe("parseIsoDate", () => {
  it("коректна дата, пробіли по краях ігноруються", () => {
    expect(parseIsoDate(" 2028-02-29 ")).toEqual({ ok: true, value: "2028-02-29" });
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["29.02.2028", "invalid_format"],
    ["2026/01/01", "invalid_format"],
    ["2026-1-1", "invalid_format"],
    ["2026-02-29", "invalid_date"],
    ["2026-04-31", "invalid_date"],
  ] as const)("%j → %s", (input, code) => {
    expect(parseIsoDate(input)).toEqual({ ok: false, code, message: DATE_MESSAGES[code] });
  });
});
