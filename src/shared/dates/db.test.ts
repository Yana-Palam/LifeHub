import { afterEach, describe, expect, it } from "vitest";

import { fromDbDate, toDbDate, toIsoDate } from "@/shared/dates";

describe("toDbDate / fromDbDate", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    // `process.env.TZ = undefined` записав би рядок "undefined" (тобто UTC) — видаляємо змінну.
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it.each(["2026-03-29", "2026-10-25", "2028-02-29", "2026-12-31", "1000-01-01", "9999-12-31"])(
    "%s ↔ північ UTC",
    (date) => {
      const iso = toIsoDate(date);
      const dbValue = toDbDate(iso);
      expect(dbValue.toISOString()).toBe(`${date}T00:00:00.000Z`);
      expect(fromDbDate(dbValue)).toBe(iso);
    },
  );

  it("не залежить від поясу процесу", () => {
    for (const tz of ["America/Los_Angeles", "Pacific/Kiritimati", "Europe/Kyiv"]) {
      process.env.TZ = tz;
      expect(toDbDate(toIsoDate("2026-03-29")).toISOString()).toBe("2026-03-29T00:00:00.000Z");
      expect(fromDbDate(new Date("2026-10-25T00:00:00Z"))).toBe("2026-10-25");
    }
  });

  it("значення не опівночі UTC — RangeError (це не колонка DATE)", () => {
    expect(() => fromDbDate(new Date("2026-03-28T22:00:00Z"))).toThrow(RangeError);
    expect(() => fromDbDate(new Date("2026-03-29T00:00:00.001Z"))).toThrow(RangeError);
    expect(() => fromDbDate(new Date("не дата"))).toThrow(RangeError);
  });
});
