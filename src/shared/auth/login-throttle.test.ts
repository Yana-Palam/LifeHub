import { describe, expect, it } from "vitest";

import {
  LOCKOUT_WINDOW_MS,
  MAX_FAILED_ATTEMPTS,
  evaluateLockout,
  lockoutWindowStart,
  normalizeEmail,
} from "./login-throttle";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe("evaluateLockout", () => {
  it("правило — 5 невдач за 15 хв", () => {
    expect(MAX_FAILED_ATTEMPTS).toBe(5);
    expect(LOCKOUT_WINDOW_MS).toBe(15 * 60_000);
  });

  it("без невдач — не заблоковано", () => {
    expect(evaluateLockout([], NOW)).toEqual({ locked: false });
  });

  it("4 невдачі у вікні — ще можна пробувати", () => {
    expect(evaluateLockout([1, 2, 3, 4].map(minutesAgo), NOW)).toEqual({ locked: false });
  });

  it("5 невдач у вікні — заблоковано до виходу найстарішої з вікна", () => {
    // Найстаріша — 10 хв тому → розблокування через 5 хв.
    expect(evaluateLockout([10, 8, 6, 4, 2].map(minutesAgo), NOW)).toEqual({
      locked: true,
      retryAfterMinutes: 5,
    });
  });

  it("6 невдач — розблокування, коли у вікні лишиться 4 (вирішує друга найстаріша)", () => {
    expect(evaluateLockout([14, 12, 8, 6, 4, 2].map(minutesAgo), NOW)).toEqual({
      locked: true,
      retryAfterMinutes: 3,
    });
  });

  it("порядок вхідних дат не важливий", () => {
    expect(evaluateLockout([2, 10, 4, 8, 6].map(minutesAgo), NOW)).toEqual({
      locked: true,
      retryAfterMinutes: 5,
    });
  });

  it("невдачі старші за 15 хв не рахуються", () => {
    expect(evaluateLockout([16, 15, 3, 2, 1].map(minutesAgo), NOW)).toEqual({ locked: false });
  });

  it("невдача рівно 15 хв тому вже поза вікном", () => {
    expect(evaluateLockout([15, 4, 3, 2, 1].map(minutesAgo), NOW)).toEqual({ locked: false });
  });

  it("хвилини округлюються вгору і щонайменше 1", () => {
    const almostExpired = new Date(NOW.getTime() - LOCKOUT_WINDOW_MS + 1_000);
    expect(evaluateLockout([almostExpired, ...[4, 3, 2, 1].map(minutesAgo)], NOW)).toEqual({
      locked: true,
      retryAfterMinutes: 1,
    });
    const halfMinute = new Date(NOW.getTime() - 10.5 * 60_000);
    expect(evaluateLockout([halfMinute, ...[4, 3, 2, 1].map(minutesAgo)], NOW)).toEqual({
      locked: true,
      retryAfterMinutes: 5,
    });
  });

  it("дати з майбутнього ігноруються", () => {
    const future = new Date(NOW.getTime() + 60_000);
    expect(evaluateLockout([future, ...[4, 3, 2, 1].map(minutesAgo)], NOW)).toEqual({
      locked: false,
    });
  });
});

describe("lockoutWindowStart", () => {
  it("на 15 хв раніше за поточний час", () => {
    expect(lockoutWindowStart(NOW)).toEqual(minutesAgo(15));
  });
});

describe("normalizeEmail", () => {
  it("прибирає пробіли по краях і переводить у нижній регістр", () => {
    expect(normalizeEmail("  Owner@LifeHub.Test ")).toBe("owner@lifehub.test");
  });
});
