import { describe, expect, it } from "vitest";

import { fieldErrorsFromZod } from "@/shared/result";

import {
  TRANSACTION_MESSAGES,
  TRANSFER_MESSAGES,
  transferCreateSchema,
  transactionCreateSchema,
  transactionIdSchema,
  transactionUpdateSchema,
  transferUpdateSchema,
} from "./transaction";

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

describe("transactionUpdateSchema (день 17)", () => {
  it("розбирає поля, а тип і ключ ідемпотентності відкидає (тип не змінюється)", () => {
    expect(transactionUpdateSchema.parse({ ...VALID, type: "income" })).toEqual({
      amount: 123_456,
      date: "2026-12-07",
      accountId: ACCOUNT,
      categoryId: CATEGORY,
      description: "Сільпо",
    });
  });

  it("не вимагає типу й ключа", () => {
    const fields = { ...VALID, type: undefined, clientRequestId: undefined };
    expect(transactionUpdateSchema.safeParse(fields).success).toBe(true);
  });

  it("порожній опис — null", () => {
    expect(transactionUpdateSchema.parse({ ...VALID, description: "   " }).description).toBeNull();
  });

  it.each([["0"], ["-1"], [""], ["1,234"]])("сума %j — помилка поля", (amount) => {
    const parsed = transactionUpdateSchema.safeParse({ ...VALID, amount });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(fieldErrorsFromZod(parsed.error).amount).toBeDefined();
  });

  it("без рахунку й категорії — помилки полів", () => {
    const parsed = transactionUpdateSchema.safeParse({ ...VALID, accountId: "", categoryId: "" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromZod(parsed.error)).toMatchObject({
        accountId: [TRANSACTION_MESSAGES.accountRequired],
        categoryId: [TRANSACTION_MESSAGES.categoryRequired],
      });
    }
  });
});

describe("transactionIdSchema", () => {
  it("приймає uuid і відхиляє решту з повідомленням «не знайдено»", () => {
    expect(transactionIdSchema.safeParse(ACCOUNT).success).toBe(true);
    const parsed = transactionIdSchema.safeParse("abc");
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe(TRANSACTION_MESSAGES.notFound);
    }
  });
});

describe("transferCreateSchema (день 18, BR-14)", () => {
  const TO_ACCOUNT = "0192f5b4-7a3c-7cc1-8f00-000000000003";
  const TRANSFER = {
    amount: "500",
    date: "2026-12-07",
    accountId: ACCOUNT,
    toAccountId: TO_ACCOUNT,
    description: "  Зняття готівки ",
    clientRequestId: REQUEST,
  };

  function transferErrorsOf(values: unknown) {
    const parsed = transferCreateSchema.safeParse(values);
    expect(parsed.success).toBe(false);
    return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
  }

  it("розбирає форму: копійки, IsoDate, обрізаний опис, без категорії", () => {
    expect(transferCreateSchema.parse(TRANSFER)).toEqual({
      amount: 50000,
      date: "2026-12-07",
      accountId: ACCOUNT,
      toAccountId: TO_ACCOUNT,
      description: "Зняття готівки",
      clientRequestId: REQUEST,
    });
  });

  it("зайві поля (тип, категорія) відкидаються", () => {
    const parsed = transferCreateSchema.parse({
      ...TRANSFER,
      type: "expense",
      categoryId: CATEGORY,
    });
    expect(parsed).not.toHaveProperty("type");
    expect(parsed).not.toHaveProperty("categoryId");
  });

  it("той самий рахунок — помилка поля «куди» (BR-14), зокрема в іншому регістрі", () => {
    expect(transferErrorsOf({ ...TRANSFER, toAccountId: ACCOUNT })).toEqual({
      toAccountId: [TRANSFER_MESSAGES.sameAccount],
    });
    expect(transferErrorsOf({ ...TRANSFER, toAccountId: ACCOUNT.toUpperCase() })).toEqual({
      toAccountId: [TRANSFER_MESSAGES.sameAccount],
    });
  });

  it.each([["0"], ["-5"], [""], ["1,234"], ["10 000 000,01"]])(
    "сума %j — помилка поля (BR-12)",
    (amount) => {
      expect(Object.keys(transferErrorsOf({ ...TRANSFER, amount }))).toEqual(["amount"]);
    },
  );

  it("обидва рахунки обов'язкові — свої повідомлення", () => {
    expect(transferErrorsOf({ ...TRANSFER, accountId: "", toAccountId: undefined })).toEqual({
      accountId: [TRANSFER_MESSAGES.fromAccountRequired],
      toAccountId: [TRANSFER_MESSAGES.toAccountRequired],
    });
  });

  it("неіснуюча дата, порожній опис, некоректний ключ", () => {
    const errors = transferErrorsOf({ ...TRANSFER, date: "2026-02-30", clientRequestId: "x" });
    expect(Object.keys(errors).sort()).toEqual(["clientRequestId", "date"]);
    expect(transferCreateSchema.parse({ ...TRANSFER, description: "   " }).description).toBeNull();
  });
});

describe("transferUpdateSchema (день 19, BR-14)", () => {
  const TO_ACCOUNT = "0192f5b4-7a3c-7cc1-8f00-000000000003";
  const CHANGES = {
    amount: "1 250,50",
    date: "2026-12-08",
    accountId: ACCOUNT,
    toAccountId: TO_ACCOUNT,
    description: " Поповнення ",
  };

  it("розбирає поля переказу; ключ, тип і категорія відкидаються", () => {
    const parsed = transferUpdateSchema.parse({
      ...CHANGES,
      type: "expense",
      categoryId: CATEGORY,
      clientRequestId: REQUEST,
    });
    expect(parsed).toEqual({
      amount: 125050,
      date: "2026-12-08",
      accountId: ACCOUNT,
      toAccountId: TO_ACCOUNT,
      description: "Поповнення",
    });
  });

  it("ключ ідемпотентності не потрібен", () => {
    expect(transferUpdateSchema.safeParse(CHANGES).success).toBe(true);
  });

  it("той самий рахунок — помилка поля «куди» (BR-14)", () => {
    const parsed = transferUpdateSchema.safeParse({ ...CHANGES, toAccountId: ACCOUNT });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromZod(parsed.error)).toEqual({
        toAccountId: [TRANSFER_MESSAGES.sameAccount],
      });
    }
  });

  it("сума 0 і порожній рахунок «куди» — помилки полів", () => {
    const parsed = transferUpdateSchema.safeParse({ ...CHANGES, amount: "0", toAccountId: "" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromZod(parsed.error)).toEqual({
        amount: [TRANSACTION_MESSAGES.amountPositive],
        toAccountId: [TRANSFER_MESSAGES.toAccountRequired],
      });
    }
  });
});
