// Обмеження БД для Transaction (roadmap, день 12; TECHNICAL_PLAN §7.3): CHECK суми й полів за
// типом (BR-12, BR-13, BR-14), опис, тригери типу категорії (BR-13), unique clientRequestId,
// FK RESTRICT для рахунків і категорій (BR-15).
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { ACCOUNT_ERRORS, CATEGORY_ERRORS, deleteAccount, deleteCategory } from "@/modules/finance";
import { accountHasTransactions } from "@/modules/finance/repository/account-repository";
import { categoryHasTransactions } from "@/modules/finance/repository/category-repository";
import { fromDbDate, isoDateFromParts, toDbDate } from "@/shared/dates";
import { db } from "@/shared/db";
import { ConflictError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

const DATE = toDbDate(isoDateFromParts(2026, 12, 5));

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  card = await db.account.create({ data: { name: "Картка", kind: "bank", openingDate: DATE } });
  cash = await db.account.create({ data: { name: "Готівка", kind: "cash", openingDate: DATE } });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

type TransactionData = {
  type: "income" | "expense" | "transfer";
  amount?: number;
  accountId?: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  description?: string | null;
  clientRequestId?: string;
};

function createTransaction(data: TransactionData) {
  return db.transaction.create({
    data: {
      amount: 10_000,
      date: DATE,
      accountId: card.id,
      clientRequestId: randomUUID(),
      ...data,
    },
  });
}

const expense = (data: Partial<TransactionData> = {}) =>
  createTransaction({ type: "expense", categoryId: food.id, ...data });
const income = (data: Partial<TransactionData> = {}) =>
  createTransaction({ type: "income", categoryId: salary.id, ...data });
const transfer = (data: Partial<TransactionData> = {}) =>
  createTransaction({ type: "transfer", toAccountId: cash.id, ...data });

describe("коректні транзакції", () => {
  it("дохід, витрата й переказ зберігаються", async () => {
    await expect(income()).resolves.toMatchObject({ type: "income", toAccountId: null });
    await expect(expense({ description: "Сільпо" })).resolves.toMatchObject({
      type: "expense",
      categoryId: food.id,
      description: "Сільпо",
    });
    await expect(transfer()).resolves.toMatchObject({
      type: "transfer",
      accountId: card.id,
      toAccountId: cash.id,
      categoryId: null,
      description: null,
    });
    expect(await db.transaction.count()).toBe(3);
  });

  it("витрата в підкатегорії витрат зберігається", async () => {
    const taxi = await db.category.create({
      data: { name: "Таксі", kind: "expense", parentId: food.id },
    });
    await expect(expense({ categoryId: taxi.id })).resolves.toMatchObject({ categoryId: taxi.id });
  });

  it("дата зберігається без зсуву (DATE)", async () => {
    const transaction = await expense();
    expect(fromDbDate(transaction.date)).toBe("2026-12-05");
    const [row] = await db.$queryRaw<{ date: string }[]>`
      SELECT "date"::text AS date FROM "Transaction" WHERE "id" = ${transaction.id}::uuid`;
    expect(row.date).toBe("2026-12-05");
  });
});

describe("сума (BR-12, Transaction_amount_check)", () => {
  it.each([1, 1_000_000_000])("сума %i коп. приймається", async (amount) => {
    await expect(expense({ amount })).resolves.toMatchObject({ amount });
  });

  it.each([0, -1, -10_000, 1_000_000_001])("сума %i коп. відхиляється", async (amount) => {
    await expect(expense({ amount })).rejects.toThrow(/Transaction_amount_check/);
  });

  it("від'ємна сума відхиляється і для переказу", async () => {
    await expect(transfer({ amount: -500 })).rejects.toThrow(/Transaction_amount_check/);
  });
});

describe("поля за типом (BR-13, BR-14, Transaction_type_check)", () => {
  it("переказ з категорією відхиляється", async () => {
    await expect(transfer({ categoryId: food.id })).rejects.toThrow(/Transaction_type_check/);
  });

  it("переказ без рахунку «куди» відхиляється", async () => {
    await expect(transfer({ toAccountId: null })).rejects.toThrow(/Transaction_type_check/);
  });

  it("переказ на той самий рахунок відхиляється", async () => {
    await expect(transfer({ toAccountId: card.id })).rejects.toThrow(/Transaction_type_check/);
  });

  it.each(["income", "expense"] as const)("%s без категорії відхиляється", async (type) => {
    await expect(createTransaction({ type, categoryId: null })).rejects.toThrow(
      /Transaction_type_check/,
    );
  });

  it.each(["income", "expense"] as const)("%s з рахунком «куди» відхиляється", async (type) => {
    await expect(
      createTransaction({
        type,
        categoryId: type === "income" ? salary.id : food.id,
        toAccountId: cash.id,
      }),
    ).rejects.toThrow(/Transaction_type_check/);
  });

  it("зміна витрати на переказ без прибирання категорії відхиляється", async () => {
    const transaction = await expense();
    await expect(
      db.transaction.update({
        where: { id: transaction.id },
        data: { type: "transfer", toAccountId: cash.id },
      }),
    ).rejects.toThrow(/Transaction_type_check/);
  });

  it("невідомий тип відхиляється (enum TransactionType)", async () => {
    await expect(
      db.$executeRaw`INSERT INTO "Transaction"
        ("id", "type", "amount", "date", "accountId", "categoryId", "clientRequestId", "updatedAt")
        VALUES (gen_random_uuid(), 'refund', 100, DATE '2026-12-05', ${card.id}::uuid,
          ${food.id}::uuid, gen_random_uuid(), now())`,
    ).rejects.toThrow(/TransactionType/);
  });
});

describe("тип категорії (BR-13, тригери)", () => {
  it("витрата з категорією доходу відхиляється", async () => {
    await expect(expense({ categoryId: salary.id })).rejects.toThrow(
      /Категорія транзакції має бути того самого типу/,
    );
  });

  it("дохід з категорією витрат відхиляється", async () => {
    await expect(income({ categoryId: food.id })).rejects.toThrow(
      /Категорія транзакції має бути того самого типу/,
    );
  });

  it("зміна типу транзакції без зміни категорії відхиляється", async () => {
    const transaction = await expense();
    await expect(
      db.transaction.update({ where: { id: transaction.id }, data: { type: "income" } }),
    ).rejects.toThrow(/Категорія транзакції має бути того самого типу/);
  });

  it("зміна категорії на категорію іншого типу відхиляється; того самого — дозволена", async () => {
    const transaction = await expense();
    await expect(
      db.transaction.update({ where: { id: transaction.id }, data: { categoryId: salary.id } }),
    ).rejects.toThrow(/Категорія транзакції має бути того самого типу/);

    const cafe = await db.category.create({ data: { name: "Кафе", kind: "expense" } });
    await expect(
      db.transaction.update({ where: { id: transaction.id }, data: { categoryId: cafe.id } }),
    ).resolves.toMatchObject({ categoryId: cafe.id });
  });

  it("тип категорії, що використовується в транзакціях, не змінюється", async () => {
    await expense();
    await expect(
      db.category.update({ where: { id: food.id }, data: { kind: "income" } }),
    ).rejects.toThrow(/Category_kind_in_use_check|використовується в транзакціях/);
  });

  it("тип категорії без транзакцій змінюється як і раніше", async () => {
    await income();
    await expect(
      db.category.update({ where: { id: food.id }, data: { kind: "income" } }),
    ).resolves.toMatchObject({ kind: "income" });
  });

  it("неіснуюча категорія відхиляється зовнішнім ключем", async () => {
    await expect(expense({ categoryId: "019ad000-0000-7000-8000-000000000000" })).rejects.toThrow(
      /Transaction_categoryId_fkey/,
    );
  });
});

describe("опис (Transaction_description_check)", () => {
  it("опис до 500 символів приймається", async () => {
    await expect(expense({ description: "я".repeat(500) })).resolves.toBeTruthy();
  });

  it.each(["", "я".repeat(501)])("опис довжини %#: відхиляється", async (description) => {
    await expect(expense({ description })).rejects.toThrow(/Transaction_description_check/);
  });
});

describe("ідемпотентність (clientRequestId unique)", () => {
  it("повторний clientRequestId відхиляється, дубль не створюється", async () => {
    const clientRequestId = randomUUID();
    await expense({ clientRequestId });
    await expect(income({ clientRequestId })).rejects.toThrow(/clientRequestId/);
    expect(await db.transaction.count()).toBe(1);
  });
});

describe("рахунки й категорії з транзакціями (BR-15, FK RESTRICT)", () => {
  it("неіснуючий рахунок відхиляється зовнішнім ключем", async () => {
    await expect(transfer({ toAccountId: "019ad000-0000-7000-8000-000000000000" })).rejects.toThrow(
      /Transaction_toAccountId_fkey/,
    );
  });

  it("рахунок «звідки» і рахунок «куди» не видаляються напряму", async () => {
    await transfer();
    await expect(db.account.delete({ where: { id: card.id } })).rejects.toThrow(
      /Transaction_accountId_fkey/,
    );
    await expect(db.account.delete({ where: { id: cash.id } })).rejects.toThrow(
      /Transaction_toAccountId_fkey/,
    );
    expect(await db.account.count()).toBe(2);
  });

  it("категорія з транзакціями не видаляється напряму", async () => {
    await expense();
    await expect(db.category.delete({ where: { id: food.id } })).rejects.toThrow(
      /Transaction_categoryId_fkey/,
    );
  });

  it("deleteAccount: рахунок з транзакцією (і як отримувач переказу) — ConflictError BR-15", async () => {
    await transfer();
    for (const id of [card.id, cash.id]) {
      const error = await deleteAccount(id).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ rule: "BR-15", message: ACCOUNT_ERRORS.hasTransactions });
    }
    expect(await db.account.count()).toBe(2);
  });

  it("deleteCategory: категорія з транзакцією — ConflictError BR-15", async () => {
    await expense();
    const error = await deleteCategory(food.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toMatchObject({ rule: "BR-15", message: CATEGORY_ERRORS.hasTransactions });
    expect(await db.category.count()).toBe(2);
  });

  it("після видалення транзакції рахунок і категорію можна видалити", async () => {
    const transaction = await expense();
    await db.transaction.delete({ where: { id: transaction.id } });
    await deleteCategory(food.id);
    await deleteAccount(card.id);
    expect(await db.category.count()).toBe(1);
    expect(await db.account.count()).toBe(1);
  });
});

describe("accountHasTransactions / categoryHasTransactions (запити до Transaction)", () => {
  it("без транзакцій — false", async () => {
    expect(await accountHasTransactions(card.id)).toBe(false);
    expect(await categoryHasTransactions(food.id)).toBe(false);
  });

  it("рахунок знаходиться і як accountId, і як toAccountId переказу", async () => {
    await transfer();
    expect(await accountHasTransactions(card.id)).toBe(true);
    expect(await accountHasTransactions(cash.id)).toBe(true);
    expect(await categoryHasTransactions(food.id)).toBe(false);
  });

  it("категорія знаходиться за categoryId; інші — ні", async () => {
    await expense({ accountId: cash.id });
    expect(await categoryHasTransactions(food.id)).toBe(true);
    expect(await categoryHasTransactions(salary.id)).toBe(false);
    expect(await accountHasTransactions(card.id)).toBe(false);
  });
});

describe("зміни наявних транзакцій", () => {
  it("UPDATE теж перевіряє CHECK суми й опису", async () => {
    const transaction = await expense();
    await expect(
      db.transaction.update({ where: { id: transaction.id }, data: { amount: 0 } }),
    ).rejects.toThrow(/Transaction_amount_check/);
    await expect(
      db.transaction.update({ where: { id: transaction.id }, data: { description: "" } }),
    ).rejects.toThrow(/Transaction_description_check/);
  });

  it("витрату можна змінити на дохід разом із категорією доходу", async () => {
    const transaction = await expense();
    await expect(
      db.transaction.update({
        where: { id: transaction.id },
        data: { type: "income", categoryId: salary.id },
      }),
    ).resolves.toMatchObject({ type: "income", categoryId: salary.id });
  });

  it("переказ можна змінити на витрату, прибравши рахунок «куди» й додавши категорію", async () => {
    const transaction = await transfer();
    await expect(
      db.transaction.update({
        where: { id: transaction.id },
        data: { type: "expense", toAccountId: null, categoryId: food.id },
      }),
    ).resolves.toMatchObject({ type: "expense", toAccountId: null, categoryId: food.id });
  });

  it("БД не забороняє архівні рахунок і категорію — це правило сервісу (історія зберігається, BR-15)", async () => {
    const archivedAt = new Date();
    await db.account.update({ where: { id: card.id }, data: { archivedAt } });
    await db.category.update({ where: { id: food.id }, data: { archivedAt } });
    await expect(expense()).resolves.toMatchObject({ accountId: card.id, categoryId: food.id });
  });
});
