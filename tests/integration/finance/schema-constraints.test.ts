// Обмеження БД для Account і Category (roadmap, день 8; TECHNICAL_PLAN §7.3): CHECK, тригер
// ієрархії категорій, унікальність назв серед неархівних, RESTRICT для батьківської категорії.
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/shared/db";
import { fromDbDate, isoDateFromParts, toDbDate } from "@/shared/dates";

import { resetDatabase } from "../reset-database";

const OPENING_DATE = toDbDate(isoDateFromParts(2026, 12, 1));

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

function createAccount(data: { name: string; openingBalance?: number; archivedAt?: Date }) {
  return db.account.create({ data: { kind: "bank", openingDate: OPENING_DATE, ...data } });
}

function createCategory(data: {
  name: string;
  kind?: "income" | "expense";
  parentId?: string;
  archivedAt?: Date;
}) {
  return db.category.create({ data: { kind: "expense", ...data } });
}

describe("Account", () => {
  it("зберігає коректний рахунок: від'ємний початковий баланс і межі ±10 000 000 ₴", async () => {
    await createAccount({ name: "Кредитка", openingBalance: -1_000_000_000 });
    await createAccount({ name: "Депозит", openingBalance: 1_000_000_000 });
    const card = await createAccount({ name: "Картка" });
    expect(card).toMatchObject({ openingBalance: 0, sortOrder: 0, archivedAt: null });
  });

  it.each(["", "   ", " Картка", "Картка ", "я".repeat(101)])(
    "назва %j відхиляється (Account_name_check)",
    async (name) => {
      await expect(createAccount({ name })).rejects.toThrow(/Account_name_check/);
    },
  );

  it.each([1_000_000_001, -1_000_000_001])(
    "початковий баланс %i поза межами (Account_openingBalance_check)",
    async (openingBalance) => {
      await expect(createAccount({ name: "Картка", openingBalance })).rejects.toThrow(
        /Account_openingBalance_check/,
      );
    },
  );

  it("назва унікальна серед неархівних без урахування регістру", async () => {
    await createAccount({ name: "Картка Ґ" });
    await expect(createAccount({ name: "КАРТКА ґ" })).rejects.toThrow(/Account_name_active_key/);
  });

  it("поруч з архівним рахунком можна створити активний з тією самою назвою", async () => {
    await createAccount({ name: "Готівка", archivedAt: new Date() });
    await createAccount({ name: "Готівка", archivedAt: new Date() });
    await createAccount({ name: "Готівка" });
    expect(await db.account.count()).toBe(3);
  });

  it("дата початкового балансу зберігається без зсуву (DATE)", async () => {
    const account = await createAccount({ name: "Картка" });
    expect(fromDbDate(account.openingDate)).toBe("2026-12-01");
    const [row] = await db.$queryRaw<{ date: string }[]>`
      SELECT "openingDate"::text AS date FROM "Account" WHERE "id" = ${account.id}::uuid`;
    expect(row.date).toBe("2026-12-01");
  });

  it("невідомий тип рахунку відхиляється (enum AccountKind)", async () => {
    await expect(
      db.$executeRaw`INSERT INTO "Account" ("id", "name", "kind", "openingDate", "updatedAt")
        VALUES (gen_random_uuid(), 'Крипта', 'crypto', DATE '2026-12-01', now())`,
    ).rejects.toThrow(/AccountKind/);
  });
});

describe("Category", () => {
  it.each(["", "   ", " Їжа", "Їжа ", "я".repeat(101)])(
    "назва %j відхиляється (Category_name_check)",
    async (name) => {
      await expect(createCategory({ name })).rejects.toThrow(/Category_name_check/);
    },
  );

  it("підкатегорія того самого типу зберігається", async () => {
    const parent = await createCategory({ name: "Транспорт" });
    const child = await createCategory({ name: "Таксі", parentId: parent.id });
    expect(child.parentId).toBe(parent.id);
  });

  it("підкатегорія іншого типу відхиляється", async () => {
    const parent = await createCategory({ name: "Зарплата", kind: "income" });
    await expect(
      createCategory({ name: "Премії", kind: "expense", parentId: parent.id }),
    ).rejects.toThrow(/того самого типу/);
  });

  it("третій рівень відхиляється", async () => {
    const top = await createCategory({ name: "Транспорт" });
    const child = await createCategory({ name: "Авто", parentId: top.id });
    await expect(createCategory({ name: "Пальне", parentId: child.id })).rejects.toThrow(
      /не більше двох рівнів/,
    );
  });

  it("категорія не може бути батьком сама собі (Category_parentId_check)", async () => {
    const category = await createCategory({ name: "Інше" });
    await expect(
      db.category.update({ where: { id: category.id }, data: { parentId: category.id } }),
    ).rejects.toThrow(/Category_parentId_check/);
  });

  it("категорію з підкатегоріями не можна перенести під іншу", async () => {
    const transport = await createCategory({ name: "Транспорт" });
    await createCategory({ name: "Таксі", parentId: transport.id });
    const other = await createCategory({ name: "Інше" });
    await expect(
      db.category.update({ where: { id: transport.id }, data: { parentId: other.id } }),
    ).rejects.toThrow(/з підкатегоріями/);
  });

  it("тип категорії з підкатегоріями не змінюється; без підкатегорій — змінюється", async () => {
    const transport = await createCategory({ name: "Транспорт" });
    await createCategory({ name: "Таксі", parentId: transport.id });
    await expect(
      db.category.update({ where: { id: transport.id }, data: { kind: "income" } }),
    ).rejects.toThrow(/з підкатегоріями/);

    const lonely = await createCategory({ name: "Підробіток" });
    await expect(
      db.category.update({ where: { id: lonely.id }, data: { kind: "income" } }),
    ).resolves.toMatchObject({ kind: "income" });
  });

  it("підкатегорію можна перенести під іншого батька того самого типу або зробити верхньою", async () => {
    const a = await createCategory({ name: "Розваги" });
    const b = await createCategory({ name: "Освіта" });
    const books = await createCategory({ name: "Книги", parentId: a.id });
    await db.category.update({ where: { id: books.id }, data: { parentId: b.id } });
    await expect(
      db.category.update({ where: { id: books.id }, data: { parentId: null } }),
    ).resolves.toMatchObject({ parentId: null });
  });

  it("підкатегорію не можна перенести під батька іншого типу", async () => {
    const income = await createCategory({ name: "Зарплата", kind: "income" });
    const expense = await createCategory({ name: "Транспорт" });
    const taxi = await createCategory({ name: "Таксі", parentId: expense.id });
    await expect(
      db.category.update({ where: { id: taxi.id }, data: { parentId: income.id } }),
    ).rejects.toThrow(/того самого типу/);
  });

  it("тип підкатегорії не може відрізнятися від типу батька", async () => {
    const parent = await createCategory({ name: "Транспорт" });
    const taxi = await createCategory({ name: "Таксі", parentId: parent.id });
    await expect(
      db.category.update({ where: { id: taxi.id }, data: { kind: "income" } }),
    ).rejects.toThrow(/того самого типу/);
  });

  it("категорію верхнього рівня без підкатегорій можна зробити підкатегорією", async () => {
    const parent = await createCategory({ name: "Транспорт" });
    const taxi = await createCategory({ name: "Таксі" });
    await expect(
      db.category.update({ where: { id: taxi.id }, data: { parentId: parent.id } }),
    ).resolves.toMatchObject({ parentId: parent.id });
  });

  it("назва унікальна серед неархівних сусідів без урахування регістру", async () => {
    await createCategory({ name: "Продукти" });
    await expect(createCategory({ name: "ПРОДУКТИ" })).rejects.toThrow(/Category_name_active_key/);

    const parent = await createCategory({ name: "Розваги" });
    await createCategory({ name: "Книги", parentId: parent.id });
    await expect(createCategory({ name: "книги", parentId: parent.id })).rejects.toThrow(
      /Category_name_active_key/,
    );
  });

  it("однакові назви дозволені: інший тип, інший батько, архівний дублікат", async () => {
    await createCategory({ name: "Інше", kind: "expense" });
    await createCategory({ name: "Інше", kind: "income" });

    const fun = await createCategory({ name: "Розваги" });
    const study = await createCategory({ name: "Освіта" });
    await createCategory({ name: "Книги", parentId: fun.id });
    await createCategory({ name: "Книги", parentId: study.id });
    // Однойменна категорія верхнього рівня поруч із підкатегорією.
    await createCategory({ name: "Книги" });

    await createCategory({ name: "Таксі", archivedAt: new Date() });
    await createCategory({ name: "Таксі" });
    expect(await db.category.count()).toBe(9);
  });

  it("батька з підкатегоріями не можна видалити (RESTRICT, BR-15)", async () => {
    const parent = await createCategory({ name: "Транспорт" });
    await createCategory({ name: "Таксі", parentId: parent.id });
    await expect(db.category.delete({ where: { id: parent.id } })).rejects.toThrow(
      /Category_parentId_fkey/,
    );
    expect(await db.category.count()).toBe(2);
  });

  it("неіснуючий батько відхиляється зовнішнім ключем", async () => {
    await expect(
      createCategory({ name: "Сирота", parentId: "019ad000-0000-7000-8000-000000000000" }),
    ).rejects.toThrow(/Category_parentId_fkey/);
  });
});
