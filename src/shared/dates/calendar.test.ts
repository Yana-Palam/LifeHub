import { afterEach, describe, expect, it } from "vitest";

import {
  addDays,
  isWithinRange,
  monthBounds,
  toIsoDate,
  weekBounds,
  type DateRange,
} from "@/shared/dates";

const d = toIsoDate;
const range = (start: string, end: string): DateRange => ({ start: d(start), end: d(end) });

describe("monthBounds", () => {
  it.each([
    ["2026-01-15", "2026-01-01", "2026-01-31"],
    ["2026-01-01", "2026-01-01", "2026-01-31"],
    ["2026-01-31", "2026-01-01", "2026-01-31"],
    ["2026-02-10", "2026-02-01", "2026-02-28"],
    ["2028-02-10", "2028-02-01", "2028-02-29"],
    ["2100-02-10", "2100-02-01", "2100-02-28"],
    ["2000-02-29", "2000-02-01", "2000-02-29"],
    ["2026-04-30", "2026-04-01", "2026-04-30"],
    // Місяці з переходом на літній/зимовий час — межі не зсуваються.
    ["2026-03-29", "2026-03-01", "2026-03-31"],
    ["2026-10-25", "2026-10-01", "2026-10-31"],
    ["2026-12-31", "2026-12-01", "2026-12-31"],
  ])("%s → %s … %s", (date, start, end) => {
    expect(monthBounds(d(date))).toEqual(range(start, end));
  });
});

describe("weekBounds (понеділок–неділя)", () => {
  it.each([
    // 30.11.2026 — понеділок.
    ["2026-11-30", "2026-11-30", "2026-12-06"],
    ["2026-12-06", "2026-11-30", "2026-12-06"], // неділя — кінець тижня, а не початок
    ["2026-12-03", "2026-11-30", "2026-12-06"], // тиждень через межу місяця
    // Через межу року: 31.12.2026 — четвер.
    ["2026-12-31", "2026-12-28", "2027-01-03"],
    ["2027-01-01", "2026-12-28", "2027-01-03"],
    ["2027-01-03", "2026-12-28", "2027-01-03"],
    // Через 29 лютого високосного року.
    ["2028-02-29", "2028-02-28", "2028-03-05"],
    // Тиждень із переходом на літній / зимовий час (неділя — день переходу).
    ["2026-03-29", "2026-03-23", "2026-03-29"],
    ["2026-03-30", "2026-03-30", "2026-04-05"],
    ["2026-10-25", "2026-10-19", "2026-10-25"],
  ])("%s → %s … %s", (date, start, end) => {
    expect(weekBounds(d(date))).toEqual(range(start, end));
  });

  it("тиждень завжди має 7 днів", () => {
    let date = d("2026-01-01");
    for (let i = 0; i < 800; i += 1) {
      const { start, end } = weekBounds(date);
      expect(addDays(start, 6)).toBe(end);
      expect(isWithinRange(date, { start, end })).toBe(true);
      date = addDays(date, 1);
    }
  });
});

describe("addDays", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2026-02-28", 1, "2026-03-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2027-01-01", -1, "2026-12-31"],
    ["2026-03-28", 1, "2026-03-29"],
    ["2026-03-29", 1, "2026-03-30"],
    ["2026-10-25", 1, "2026-10-26"],
    ["2026-11-30", 7, "2026-12-07"],
    ["2026-11-30", -7, "2026-11-23"],
    ["2026-11-30", 0, "2026-11-30"],
    ["2026-01-01", 365, "2027-01-01"],
    ["2028-01-01", 366, "2029-01-01"],
  ])("%s %+i → %s", (date, days, expected) => {
    expect(addDays(d(date), days)).toBe(expected);
  });

  it("лише цілі дні в розумних межах", () => {
    expect(() => addDays(d("2026-01-01"), 1.5)).toThrow(RangeError);
    expect(() => addDays(d("2026-01-01"), Number.NaN)).toThrow(RangeError);
    expect(() => addDays(d("2026-01-01"), 1e9)).toThrow(/до 3300000/);
  });

  it("вихід за роки 1000–9999 — RangeError", () => {
    expect(() => addDays(d("9999-12-31"), 1)).toThrow(RangeError);
    expect(() => addDays(d("1000-01-01"), -1)).toThrow(RangeError);
    expect(() => weekBounds(d("1000-01-01"))).toThrow(RangeError);
    expect(monthBounds(d("9999-12-15"))).toEqual(range("9999-12-01", "9999-12-31"));
  });
});

describe("isWithinRange", () => {
  const march = range("2026-03-01", "2026-03-31");

  it("межі включно", () => {
    expect(isWithinRange(d("2026-03-01"), march)).toBe(true);
    expect(isWithinRange(d("2026-03-31"), march)).toBe(true);
    expect(isWithinRange(d("2026-02-28"), march)).toBe(false);
    expect(isWithinRange(d("2026-04-01"), march)).toBe(false);
  });
});

describe("незалежність від поясу процесу", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    // `process.env.TZ = undefined` записав би рядок "undefined" (тобто UTC) — видаляємо змінну.
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it.each(["UTC", "America/Los_Angeles", "Pacific/Kiritimati", "Europe/Kyiv"])("TZ=%s", (tz) => {
    process.env.TZ = tz;
    // Контроль: зміна TZ справді діє в цьому процесі (інакше тест нічого б не перевіряв).
    if (tz === "Pacific/Kiritimati") expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-840);
    expect(monthBounds(d("2026-03-29"))).toEqual(range("2026-03-01", "2026-03-31"));
    expect(weekBounds(d("2026-10-25"))).toEqual(range("2026-10-19", "2026-10-25"));
    expect(addDays(d("2026-03-28"), 2)).toBe("2026-03-30");
    expect(addDays(d("2026-10-24"), 2)).toBe("2026-10-26");
  });
});
