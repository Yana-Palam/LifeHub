import { afterEach, describe, expect, it } from "vitest";

import { KYIV_TIME_ZONE, todayInKyiv, toKyivDate } from "@/shared/dates";

const at = (iso: string) => new Date(iso);

describe("toKyivDate", () => {
  it("пояс — Europe/Kyiv", () => {
    expect(KYIV_TIME_ZONE).toBe("Europe/Kyiv");
  });

  it.each([
    // Зима (EET, UTC+2): київська північ — 22:00 UTC попереднього дня.
    ["2026-01-14T21:59:59.999Z", "2026-01-14"],
    ["2026-01-14T22:00:00.000Z", "2026-01-15"],
    // Літо (EEST, UTC+3): київська північ — 21:00 UTC.
    ["2026-07-14T20:59:59.999Z", "2026-07-14"],
    ["2026-07-14T21:00:00.000Z", "2026-07-15"],
    // Новий рік: 31.12 22:00 UTC — уже 1 січня в Києві.
    ["2026-12-31T21:59:59Z", "2026-12-31"],
    ["2026-12-31T22:00:00Z", "2027-01-01"],
    // Кінець місяця: 30.04 21:00 UTC — уже 1 травня в Києві (літній час).
    ["2026-04-30T20:59:59Z", "2026-04-30"],
    ["2026-04-30T21:00:00Z", "2026-05-01"],
    // Високосний рік: 28.02.2028 22:00 UTC — 29 лютого в Києві.
    ["2028-02-28T22:00:00Z", "2028-02-29"],
    ["2028-02-29T22:00:00Z", "2028-03-01"],
  ])("%s → %s", (instant, expected) => {
    expect(toKyivDate(at(instant))).toBe(expected);
  });

  describe("перехід на літній час — 29.03.2026, 03:00 → 04:00 за Києвом (01:00 UTC)", () => {
    it.each([
      ["2026-03-28T21:59:59Z", "2026-03-28"], // 23:59:59 EET
      ["2026-03-28T22:00:00Z", "2026-03-29"], // 00:00 EET
      ["2026-03-29T00:59:59Z", "2026-03-29"], // 02:59:59 EET
      ["2026-03-29T01:00:00Z", "2026-03-29"], // 04:00 EEST
      ["2026-03-29T20:59:59Z", "2026-03-29"], // 23:59:59 EEST
      ["2026-03-29T21:00:00Z", "2026-03-30"], // 00:00 EEST — північ уже на годину раніше в UTC
    ])("%s → %s", (instant, expected) => {
      expect(toKyivDate(at(instant))).toBe(expected);
    });
  });

  describe("перехід на зимовий час — 25.10.2026, 04:00 → 03:00 за Києвом (01:00 UTC)", () => {
    it.each([
      ["2026-10-24T20:59:59Z", "2026-10-24"], // 23:59:59 EEST
      ["2026-10-24T21:00:00Z", "2026-10-25"], // 00:00 EEST
      ["2026-10-25T00:59:59Z", "2026-10-25"], // 03:59:59 EEST
      ["2026-10-25T01:00:00Z", "2026-10-25"], // 03:00 EET (година повторюється)
      ["2026-10-25T21:59:59Z", "2026-10-25"], // 23:59:59 EET
      ["2026-10-25T22:00:00Z", "2026-10-26"], // 00:00 EET
    ])("%s → %s", (instant, expected) => {
      expect(toKyivDate(at(instant))).toBe(expected);
    });
  });

  it("Invalid Date — RangeError", () => {
    expect(() => toKyivDate(new Date("не дата"))).toThrow(RangeError);
  });
});

describe("todayInKyiv", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    // `process.env.TZ = undefined` записав би рядок "undefined" (тобто UTC) — видаляємо змінну.
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it("рахує за київським годинником, а не за поясом сервера", () => {
    // 23:30 UTC 31 січня = 01:30 1 лютого в Києві; сервер у UTC вважав би, що ще 31 січня.
    const now = at("2026-01-31T23:30:00Z");
    for (const tz of ["UTC", "America/Los_Angeles", "Pacific/Kiritimati", "Europe/Kyiv"]) {
      process.env.TZ = tz;
      expect(todayInKyiv(now)).toBe("2026-02-01");
    }
  });

  it("без аргументу — поточний момент", () => {
    const before = toKyivDate(new Date());
    const today = todayInKyiv();
    const after = toKyivDate(new Date());
    expect([before, after]).toContain(today);
  });
});
