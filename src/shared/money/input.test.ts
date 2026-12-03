import { describe, expect, it } from "vitest";

import { kopecksToMoneyInput, normalizeMoneyInput, toggleMoneySign } from "./input";
import { toKopecks } from "./kopecks";
import { parseUah } from "./parse";

const NBSP = " ";

describe("kopecksToMoneyInput", () => {
  it("форматує без знака валюти, з нерозривними пробілами", () => {
    expect(kopecksToMoneyInput(toKopecks(123456))).toBe(`1${NBSP}234,56`);
  });

  it("нуль і дрібні суми — завжди з копійками", () => {
    expect(kopecksToMoneyInput(toKopecks(0))).toBe("0,00");
    expect(kopecksToMoneyInput(toKopecks(5))).toBe("0,05");
  });

  it("від'ємна сума — з типографським мінусом", () => {
    expect(kopecksToMoneyInput(toKopecks(-150000))).toBe(`−1${NBSP}500,00`);
  });

  it("результат знову розбирається parseUah у ту саму суму", () => {
    for (const value of [0, 1, 99, 100, 123456, -987654321, 1_000_000_000]) {
      const parsed = parseUah(kopecksToMoneyInput(toKopecks(value)), { allowNegative: true });
      expect(parsed).toEqual({ ok: true, value });
    }
  });
});

describe("normalizeMoneyInput", () => {
  it("крапка, кома, пробіли й «₴» → охайний формат", () => {
    expect(normalizeMoneyInput("1234.5")).toBe(`1${NBSP}234,50`);
    expect(normalizeMoneyInput(" 1 234,56 ₴ ")).toBe(`1${NBSP}234,56`);
    expect(normalizeMoneyInput(",5")).toBe("0,50");
    expect(normalizeMoneyInput("0")).toBe("0,00");
  });

  it("мінус — лише з allowNegative; без нього текст лишається для помилки поля", () => {
    expect(normalizeMoneyInput("-500", { allowNegative: true })).toBe("−500,00");
    expect(normalizeMoneyInput("−0,5", { allowNegative: true })).toBe("−0,50");
    expect(normalizeMoneyInput("-500")).toBe("-500");
  });

  it("некоректний або порожній текст не змінюється", () => {
    expect(normalizeMoneyInput("")).toBe("");
    expect(normalizeMoneyInput("abc")).toBe("abc");
    expect(normalizeMoneyInput("1,234")).toBe("1,234");
    expect(normalizeMoneyInput("1.234,56")).toBe("1.234,56");
    expect(normalizeMoneyInput("100000000")).toBe("100000000");
  });

  it("мінус нуль стає нулем", () => {
    expect(normalizeMoneyInput("-0", { allowNegative: true })).toBe("0,00");
  });
});

describe("toggleMoneySign", () => {
  it("додає й прибирає мінус (обидва види)", () => {
    expect(toggleMoneySign(`1${NBSP}234,56`)).toBe(`−1${NBSP}234,56`);
    expect(toggleMoneySign(`−1${NBSP}234,56`)).toBe(`1${NBSP}234,56`);
    expect(toggleMoneySign("-5")).toBe("5");
  });

  it("порожнє поле — лише мінус, щоб далі вводити цифри", () => {
    expect(toggleMoneySign("")).toBe("−");
    expect(toggleMoneySign("−")).toBe("");
  });

  it("обрізає пробіли по краях", () => {
    expect(toggleMoneySign("  12 ")).toBe("−12");
  });

  it("двічі — повертає вихідну суму", () => {
    expect(toggleMoneySign(toggleMoneySign("750,00"))).toBe("750,00");
  });
});
