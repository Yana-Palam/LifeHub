import { describe, expect, it } from "vitest";

import {
  DATE_MESSAGES,
  formatDate,
  INVALID_DISPLAY_FORMAT_MESSAGE,
  parseDisplayDate,
  toIsoDate,
} from "@/shared/dates";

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
