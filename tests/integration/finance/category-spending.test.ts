// Витрати за категоріями місяця (roadmap день 24; DSH-4, PRODUCT §10.2, BR-2, BR-15, Q11): SQL-
// агрегація з тестовою БД — підкатегорії згортаються в батьківські, перекази й доходи не входять,
// межі місяця за датою операції, архівні категорії й рахунки враховуються, підсумок збігається з
// витратами `getMonthSummary` і з історією, відфільтрованою за категорією.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  archiveAccount,
  archiveCategory,
  getMonthCategorySpending,
  getMonthSummary,
  listTransactionHistory,
} from "@/modules/finance";
import { isoDateFromParts, monthBounds, toDbDate, toIsoDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let veg: { id: string };
let meat: { id: string };
let home: { id: string };
let cafe: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2020, 1, 1));
  card = await db.account.create({ data: { name: "Картка", kind: "bank", openingDate } });
  cash = await db.account.create({ data: { name: "Готівка", kind: "cash", openingDate } });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense", sortOrder: 0 } });
  veg = await db.category.create({ data: { name: "Овочі", kind: "expense", parentId: food.id } });
  meat = await db.category.create({ data: { name: "Мʼясо", kind: "expense", parentId: food.id } });
  home = await db.category.create({ data: { name: "Дім", kind: "expense", sortOrder: 1 } });
  cafe = await db.category.create({ data: { name: "Кафе", kind: "expense", sortOrder: 2 } });
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

type Row = {
  type: "income" | "expense" | "transfer";
  amount: number;
  date: IsoDate;
  categoryId?: string;
  accountId?: string;
};

async function insert(rows: Row[]): Promise<void> {
  for (const row of rows) {
    await db.transaction.create({
      data: {
        type: row.type,
        amount: row.amount,
        date: toDbDate(row.date),
        accountId: row.accountId ?? card.id,
        toAccountId: row.type === "transfer" ? cash.id : null,
        categoryId:
          row.type === "transfer"
            ? null
            : (row.categoryId ?? (row.type === "income" ? salary.id : food.id)),
        clientRequestId: randomUUID(),
      },
    });
  }
}

const iso = toIsoDate;
const spendingOf = (date: string) => getMonthCategorySpending({ date: iso(date) });
const pairs = (spending: Awaited<ReturnType<typeof spendingOf>>) =>
  spending.categories.map((item) => [item.name, item.amount, item.archived]);

describe("згортання підкатегорій", () => {
  it("витрати підкатегорій входять у батьківську, порядок — за сумою", async () => {
    await insert([
      { type: "expense", amount: 100_00, date: iso("2026-04-02"), categoryId: food.id },
      { type: "expense", amount: 20_50, date: iso("2026-04-03"), categoryId: veg.id },
      { type: "expense", amount: 30_00, date: iso("2026-04-04"), categoryId: meat.id },
      { type: "expense", amount: 200_00, date: iso("2026-04-05"), categoryId: home.id },
      { type: "expense", amount: 9_99, date: iso("2026-04-06"), categoryId: cafe.id },
    ]);
    const spending = await spendingOf("2026-04-15");
    expect(spending.month).toEqual(monthBounds(iso("2026-04-15")));
    expect(pairs(spending)).toEqual([
      ["Дім", 200_00, false],
      ["Продукти", 150_50, false],
      ["Кафе", 9_99, false],
    ]);
    expect(spending.total).toBe(360_49);
  });

  it("без витрат за місяць — порожньо й нуль", async () => {
    await insert([{ type: "expense", amount: 10_00, date: iso("2026-03-31") }]);
    expect(await spendingOf("2026-04-01")).toMatchObject({ total: 0, categories: [] });
  });
});

describe("що входить у витрати (BR-2)", () => {
  it("доходи й перекази не входять", async () => {
    await insert([
      { type: "income", amount: 1_000_00, date: iso("2026-04-02") },
      { type: "transfer", amount: 500_00, date: iso("2026-04-02") },
      { type: "expense", amount: 40_00, date: iso("2026-04-02"), categoryId: veg.id },
    ]);
    const spending = await spendingOf("2026-04-10");
    expect(pairs(spending)).toEqual([["Продукти", 40_00, false]]);
    expect(spending.total).toBe(40_00);
  });
});

describe("межі місяця", () => {
  it("31-ше — у старому місяці, 1-ше — у новому; майбутні дати — у свій місяць (Q11)", async () => {
    await insert([
      { type: "expense", amount: 1_00, date: iso("2026-03-31"), categoryId: home.id },
      { type: "expense", amount: 2_00, date: iso("2026-04-01"), categoryId: home.id },
      { type: "expense", amount: 3_00, date: iso("2026-04-30"), categoryId: cafe.id },
      { type: "expense", amount: 4_00, date: iso("2026-05-01"), categoryId: cafe.id },
    ]);
    expect(pairs(await spendingOf("2026-03-10"))).toEqual([["Дім", 1_00, false]]);
    expect(pairs(await spendingOf("2026-04-10"))).toEqual([
      ["Кафе", 3_00, false],
      ["Дім", 2_00, false],
    ]);
    expect(pairs(await spendingOf("2026-05-10"))).toEqual([["Кафе", 4_00, false]]);
  });
});

describe("архів (BR-15)", () => {
  it("архівна батьківська з підкатегоріями й архівний рахунок — враховуються з позначкою", async () => {
    await insert([
      { type: "expense", amount: 15_00, date: iso("2026-04-02"), categoryId: veg.id },
      { type: "expense", amount: 5_00, date: iso("2026-04-02"), categoryId: home.id },
      {
        type: "expense",
        amount: 7_00,
        date: iso("2026-04-03"),
        categoryId: home.id,
        accountId: cash.id,
      },
    ]);
    await archiveCategory(food.id);
    await archiveAccount(cash.id);
    expect(pairs(await spendingOf("2026-04-10"))).toEqual([
      ["Продукти", 15_00, true],
      ["Дім", 12_00, false],
    ]);
  });
});

describe("звірка з іншими підсумками", () => {
  it("total = витрати getMonthSummary; сума категорії = історія з фільтром цієї категорії", async () => {
    await insert([
      { type: "expense", amount: 12_34, date: iso("2026-04-01"), categoryId: food.id },
      { type: "expense", amount: 56_78, date: iso("2026-04-15"), categoryId: meat.id },
      { type: "expense", amount: 90_00, date: iso("2026-04-30"), categoryId: cafe.id },
      { type: "income", amount: 300_00, date: iso("2026-04-10") },
      { type: "transfer", amount: 77_00, date: iso("2026-04-11") },
    ]);
    const date = iso("2026-04-20");
    const spending = await getMonthCategorySpending({ date });
    expect(spending.total).toBe((await getMonthSummary({ date })).expense);

    const month = monthBounds(date);
    for (const item of spending.categories) {
      const history = await listTransactionHistory({
        filters: { from: month.start, to: month.end, type: "expense", categoryId: item.categoryId },
      });
      expect(history.summary?.expense).toBe(item.amount);
    }
  });

  it("з tx викликача — те саме", async () => {
    await insert([{ type: "expense", amount: 8_00, date: iso("2026-04-02"), categoryId: veg.id }]);
    const spending = await db.$transaction((tx) =>
      getMonthCategorySpending({ date: iso("2026-04-05") }, tx),
    );
    expect(pairs(spending)).toEqual([["Продукти", 8_00, false]]);
  });
});
