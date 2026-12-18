import { describe, expect, it } from "vitest";

import { fieldErrorsFromZod } from "@/shared/result";

import { ACCOUNT_MESSAGES, accountIdSchema, accountInputSchema } from "./account";

const VALID = {
  name: "Картка",
  kind: "bank",
  openingBalance: "1 234,56",
  openingDate: "2026-12-01",
};

function errorsFor(input: unknown) {
  const parsed = accountInputSchema.safeParse(input);
  if (parsed.success) throw new Error("Очікувалась помилка валідації");
  return fieldErrorsFromZod(parsed.error);
}

describe("accountInputSchema", () => {
  it("розбирає коректний ввід у копійки й IsoDate", () => {
    expect(accountInputSchema.parse(VALID)).toEqual({
      name: "Картка",
      kind: "bank",
      openingBalance: 123456,
      openingDate: "2026-12-01",
    });
  });

  describe("назва", () => {
    it("обрізає пробіли по краях, зокрема нерозривні й табуляцію", () => {
      expect(accountInputSchema.parse({ ...VALID, name: "  Готівка ґ\t" }).name).toBe("Готівка ґ");
    });

    it.each(["", "   ", "  "])("порожня назва %j — помилка поля", (name) => {
      expect(errorsFor({ ...VALID, name })).toEqual({ name: [ACCOUNT_MESSAGES.nameRequired] });
    });

    it("відсутня назва — помилка поля", () => {
      expect(errorsFor({ ...VALID, name: undefined })).toEqual({
        name: [ACCOUNT_MESSAGES.nameRequired],
      });
    });

    it("100 символів — можна, 101 — ні (після обрізання пробілів)", () => {
      expect(
        accountInputSchema.parse({ ...VALID, name: ` ${"я".repeat(100)} ` }).name,
      ).toHaveLength(100);
      expect(errorsFor({ ...VALID, name: "я".repeat(101) })).toEqual({
        name: [ACCOUNT_MESSAGES.nameTooLong],
      });
    });

    it.each(["Обʼєднаний", "Об'єднаний", "Об’єднаний"])(
      "апостроф «%s» → канонічний ʼ (PRODUCT Q15)",
      (name) => {
        expect(accountInputSchema.parse({ ...VALID, name }).name).toBe("Обʼєднаний");
      },
    );
  });

  describe("тип", () => {
    it.each(["cash", "bank", "savings"])("%s — допустимий", (kind) => {
      expect(accountInputSchema.parse({ ...VALID, kind }).kind).toBe(kind);
    });

    it.each(["", "credit", undefined, 1])("%j — помилка «Оберіть тип рахунку»", (kind) => {
      expect(errorsFor({ ...VALID, kind })).toEqual({ kind: [ACCOUNT_MESSAGES.kindRequired] });
    });
  });

  describe("початковий баланс", () => {
    it.each([
      ["0", 0],
      ["0,00", 0],
      ["-1 234,56", -123456],
      ["−500", -50000],
      ["10 000 000", 1_000_000_000],
      ["-10 000 000,00", -1_000_000_000],
      ["0.01", 1],
      ["1 234,56 ₴", 123456],
    ])("%j → %i коп.", (openingBalance, expected) => {
      expect(accountInputSchema.parse({ ...VALID, openingBalance }).openingBalance).toBe(expected);
    });

    it.each([
      ["", "Введіть суму"],
      ["abc", "Некоректна сума. Приклад: 1 234,56"],
      ["1,234", "Не більше 2 знаків після коми"],
      ["10 000 000,01", "Сума не може перевищувати 10 000 000 ₴"],
      ["-10 000 000,01", "Сума не може перевищувати 10 000 000 ₴"],
    ])("%j — помилка %j", (openingBalance, message) => {
      expect(errorsFor({ ...VALID, openingBalance })).toEqual({ openingBalance: [message] });
    });

    it("число замість рядка не приймається (лише рядок форми → parseUah)", () => {
      expect(errorsFor({ ...VALID, openingBalance: 100 })).toHaveProperty("openingBalance");
    });
  });

  describe("дата початкового балансу", () => {
    it.each([undefined, "", "  "])("%j → undefined (сервіс підставить сьогодні)", (openingDate) => {
      expect(accountInputSchema.parse({ ...VALID, openingDate }).openingDate).toBeUndefined();
    });

    it.each([null, 20261201])("не рядок %j — українське повідомлення", (openingDate) => {
      expect(errorsFor({ ...VALID, openingDate })).toEqual({ openingDate: ["Некоректна дата"] });
    });

    it("майбутня дата дозволена", () => {
      expect(accountInputSchema.parse({ ...VALID, openingDate: "2030-01-01" }).openingDate).toBe(
        "2030-01-01",
      );
    });

    it.each([
      ["2026-02-30", "Такої дати не існує"],
      ["01.12.2026", "Некоректна дата"],
      ["2026-12-1", "Некоректна дата"],
    ])("%j — помилка %j", (openingDate, message) => {
      expect(errorsFor({ ...VALID, openingDate })).toEqual({ openingDate: [message] });
    });
  });

  it("збирає помилки всіх полів одразу", () => {
    expect(
      Object.keys(errorsFor({ name: "", kind: "x", openingBalance: "", openingDate: "x" })),
    ).toEqual(["name", "kind", "openingBalance", "openingDate"]);
  });
});

describe("accountIdSchema", () => {
  it("приймає UUID і відхиляє інше", () => {
    expect(accountIdSchema.safeParse("0192f5b4-7a3c-7cc1-8f00-000000000001").success).toBe(true);
    expect(accountIdSchema.safeParse("123").success).toBe(false);
  });
});
