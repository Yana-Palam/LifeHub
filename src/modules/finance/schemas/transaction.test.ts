import { describe, expect, it } from "vitest";

import { fieldErrorsFromZod } from "@/shared/result";

import { TRANSACTION_MESSAGES, transactionCreateSchema } from "./transaction";

const ACCOUNT = "0192f5b4-7a3c-7cc1-8f00-000000000001";
const CATEGORY = "0192f5b4-7a3c-7cc1-8f00-000000000002";
const REQUEST = "3b241101-e2bb-4255-8caf-4136c566a962";

const VALID = {
  type: "expense",
  amount: "1 234,56",
  date: "2026-12-07",
  accountId: ACCOUNT,
  categoryId: CATEGORY,
  description: "  Сільпо ",
  clientRequestId: REQUEST,
};

function errorsOf(values: unknown) {
  const parsed = transactionCreateSchema.safeParse(values);
  expect(parsed.success).toBe(false);
  return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
}

describe("transactionCreateSchema", () => {
  it("розбирає форму: копійки, IsoDate, обрізаний опис", () => {
    expect(transactionCreateSchema.parse(VALID)).toEqual({
      type: "expense",
      amount: 123456,
      date: "2026-12-07",
      accountId: ACCOUNT,
      categoryId: CATEGORY,
      description: "Сільпо",
      clientRequestId: REQUEST,
    });
    expect(
      transactionCreateSchema.parse({ ...VALID, type: "income", amount: "0,01" }),
    ).toMatchObject({ type: "income", amount: 1 });
  });

  it("сума: 0, від'ємна, 3 знаки, нечислова, порожня, понад ліміт — помилка поля (BR-12)", () => {
    expect(errorsOf({ ...VALID, amount: "0" }).amount).toEqual([
      TRANSACTION_MESSAGES.amountPositive,
    ]);
    expect(errorsOf({ ...VALID, amount: "0,00" }).amount).toEqual([
      TRANSACTION_MESSAGES.amountPositive,
    ]);
    expect(errorsOf({ ...VALID, amount: "-5" }).amount).toEqual(["Сума не може бути від'ємною"]);
    expect(errorsOf({ ...VALID, amount: "1,234" }).amount).toEqual([
      "Не більше 2 знаків після коми",
    ]);
    expect(errorsOf({ ...VALID, amount: "abc" }).amount).toEqual([
      "Некоректна сума. Приклад: 1 234,56",
    ]);
    expect(errorsOf({ ...VALID, amount: "" }).amount).toEqual(["Введіть суму"]);
    expect(errorsOf({ ...VALID, amount: "10 000 000,01" }).amount).toEqual([
      "Сума не може перевищувати 10 000 000 ₴",
    ]);
    expect(transactionCreateSchema.parse({ ...VALID, amount: "10 000 000" }).amount).toBe(
      1_000_000_000,
    );
  });

  it("дата: обов'язкова й існуюча; майбутня дозволена (Q11)", () => {
    expect(errorsOf({ ...VALID, date: "" }).date).toEqual(["Вкажіть дату"]);
    expect(errorsOf({ ...VALID, date: "2026-02-30" }).date).toEqual(["Такої дати не існує"]);
    expect(errorsOf({ ...VALID, date: "07.12.2026" }).date).toEqual(["Некоректна дата"]);
    expect(transactionCreateSchema.parse({ ...VALID, date: "2027-01-31" }).date).toBe("2027-01-31");
  });

  it("рахунок і категорія обов'язкові (BR-13)", () => {
    const errors = errorsOf({ ...VALID, accountId: "", categoryId: undefined });
    expect(errors.accountId).toEqual([TRANSACTION_MESSAGES.accountRequired]);
    expect(errors.categoryId).toEqual([TRANSACTION_MESSAGES.categoryRequired]);
  });

  it("тип — лише дохід або витрата: переказ — окрема схема (день 18)", () => {
    expect(errorsOf({ ...VALID, type: "transfer" }).type).toEqual([
      TRANSACTION_MESSAGES.typeRequired,
    ]);
    expect(errorsOf({ ...VALID, type: undefined }).type).toEqual([
      TRANSACTION_MESSAGES.typeRequired,
    ]);
  });

  it("опис: порожній, пробіли, відсутній чи null — null; понад 500 символів — помилка", () => {
    for (const description of ["", "    ", undefined, null]) {
      expect(transactionCreateSchema.parse({ ...VALID, description }).description).toBeNull();
    }
    expect(
      transactionCreateSchema.parse({ ...VALID, description: ` ${"а".repeat(500)} ` }).description,
    ).toHaveLength(500);
    expect(errorsOf({ ...VALID, description: "а".repeat(501) }).description).toEqual([
      TRANSACTION_MESSAGES.descriptionTooLong,
    ]);
  });

  it("ключ ідемпотентності — UUID", () => {
    expect(errorsOf({ ...VALID, clientRequestId: "abc" }).clientRequestId).toEqual([
      TRANSACTION_MESSAGES.invalidRequest,
    ]);
    expect(errorsOf({ ...VALID, clientRequestId: undefined }).clientRequestId).toEqual([
      TRANSACTION_MESSAGES.invalidRequest,
    ]);
  });
});
