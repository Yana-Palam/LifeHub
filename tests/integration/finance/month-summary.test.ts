// Підсумки місяця (roadmap день 22; DSH-2, PRODUCT §10.2, BR-2, A4, Q11): межі місяця за
// Києвом (операція 31-го о 23:59 vs 1-го о 00:00), перехід року, 29 лютого, перекази не
// враховуються, майбутні дати — у свій місяць, архівні рахунки й категорії враховуються,
// збіг із підсумком відфільтрованої історії.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveAccount,
  archiveCategory,
  getMonthSummary,
  listTransactionHistory,
} from "@/modules/finance";
import {
  addDays,
  isoDateFromParts,
  monthBounds,
  toDbDate,
  todayInKyiv,
  toIsoDate,
  toKyivDate,
  type IsoDate,
} from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let cafe: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2020, 1, 1));
  card = await db.account.create({ data: { name: "Картка", kind: "bank", openingDate } });
  cash = await db.account.create({ data: { name: "Готівка", kind: "cash", openingDate } });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
  cafe = await db.category.create({ data: { name: "Кафе", kind: "expense", parentId: food.id } });
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

type Row = {
  type: "income" | "expense" | "transfer";
  amount: number;
  date: IsoDate;
  accountId?: string;
  categoryId?: string;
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
const summaryOf = async (date: string) => getMonthSummary({ date: iso(date) });

describe("межі місяця за Києвом", () => {
  it("операція 31-го о 23:59 — у старому місяці, 1-го о 00:00 — у новому", async () => {
    // Момент часу стає датою під час внесення (A4, `toKyivDate`); у БД і в підсумку — лише DATE.
    // 31.01.2026 23:59 за Києвом (UTC+2) = 21:59 UTC; 01.02.2026 00:00 за Києвом = 31.01 22:00 UTC.
    const lastMinute = toKyivDate(new Date("2026-01-31T21:59:00Z"));
    const firstMinute = toKyivDate(new Date("2026-01-31T22:00:00Z"));
    expect(lastMinute).toBe("2026-01-31");
    expect(firstMinute).toBe("2026-02-01");

    await insert([
      { type: "expense", amount: 100_00, date: lastMinute },
      { type: "income", amount: 1_000_00, date: lastMinute },
      { type: "expense", amount: 7_50, date: firstMinute },
      { type: "income", amount: 30_00, date: firstMinute },
    ]);

    expect(await summaryOf("2026-01-15")).toEqual({
      month: { start: iso("2026-01-01"), end: iso("2026-01-31") },
      income: 1_000_00,
      expense: 100_00,
    });
    expect(await summaryOf("2026-02-15")).toEqual({
      month: { start: iso("2026-02-01"), end: iso("2026-02-28") },
      income: 30_00,
      expense: 7_50,
    });
  });

  it("літній час: 31.03 о 23:59 (UTC+3) — березень, 01.04 о 00:00 — квітень", async () => {
    const lastMinute = toKyivDate(new Date("2026-03-31T20:59:00Z"));
    const firstMinute = toKyivDate(new Date("2026-03-31T21:00:00Z"));
    expect([lastMinute, firstMinute]).toEqual(["2026-03-31", "2026-04-01"]);
    await insert([
      { type: "expense", amount: 11_00, date: lastMinute },
      { type: "expense", amount: 22_00, date: firstMinute },
    ]);
    expect((await summaryOf("2026-03-01")).expense).toBe(11_00);
    expect((await summaryOf("2026-04-30")).expense).toBe(22_00);
  });

  it("перехід року: 31.12 — грудень, 01.01 — січень наступного року", async () => {
    await insert([
      { type: "expense", amount: 300_00, date: iso("2026-12-31") },
      { type: "expense", amount: 40_00, date: iso("2027-01-01") },
      { type: "expense", amount: 5_00, date: iso("2025-12-31") }, // той самий місяць рік тому
    ]);
    expect((await summaryOf("2026-12-01")).expense).toBe(300_00);
    expect((await summaryOf("2027-01-31")).expense).toBe(40_00);
  });

  it("29 лютого високосного року входить у лютий", async () => {
    await insert([
      { type: "income", amount: 290_00, date: iso("2028-02-29") },
      { type: "income", amount: 1_00, date: iso("2028-03-01") },
      { type: "income", amount: 2_00, date: iso("2028-01-31") },
    ]);
    const summary = await summaryOf("2028-02-10");
    expect(summary.month).toEqual({ start: iso("2028-02-01"), end: iso("2028-02-29") });
    expect(summary.income).toBe(290_00);
  });
});

describe("що входить у підсумок", () => {
  it("перекази не є ні доходом, ні витратою (BR-2)", async () => {
    await insert([
      { type: "income", amount: 5_000_00, date: iso("2026-05-02") },
      { type: "expense", amount: 1_234_56, date: iso("2026-05-03") },
      { type: "transfer", amount: 2_000_00, date: iso("2026-05-04") },
      { type: "transfer", amount: 99_00, date: iso("2026-05-31") },
    ]);
    expect(await summaryOf("2026-05-20")).toMatchObject({ income: 5_000_00, expense: 1_234_56 });
  });

  it("місяць лише з переказами або без операцій — нулі", async () => {
    await insert([{ type: "transfer", amount: 100_00, date: iso("2026-06-10") }]);
    expect(await summaryOf("2026-06-01")).toMatchObject({ income: 0, expense: 0 });
    expect(await summaryOf("2026-07-01")).toMatchObject({ income: 0, expense: 0 });
  });

  it("сумуються всі рахунки й підкатегорії, зокрема архівні (BR-15)", async () => {
    await insert([
      { type: "expense", amount: 10_00, date: iso("2026-08-01"), categoryId: cafe.id },
      { type: "expense", amount: 20_00, date: iso("2026-08-02"), accountId: cash.id },
      { type: "income", amount: 70_00, date: iso("2026-08-03"), accountId: cash.id },
    ]);
    await archiveAccount(cash.id);
    await archiveCategory(cafe.id);
    expect(await summaryOf("2026-08-31")).toMatchObject({ income: 70_00, expense: 30_00 });
  });

  it("майбутні дати — у свій місяць (Q11): поточний місяць повністю, наступний окремо", async () => {
    // Годинник зафіксовано посеред місяця (лише Date — таймери pg не чіпаємо): 15.04.2026 12:00 за Києвом.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-04-15T09:00:00Z"));
      const today = todayInKyiv();
      expect(today).toBe("2026-04-15");
      const month = monthBounds(today);
      const nextMonthStart = addDays(month.end, 1);
      await insert([
        { type: "expense", amount: 1_00, date: month.start },
        { type: "expense", amount: 2_00, date: addDays(today, 1) }, // завтра — майбутня дата
        { type: "expense", amount: 3_00, date: month.end }, // теж пізніше за сьогодні
        { type: "expense", amount: 4_00, date: nextMonthStart },
        { type: "income", amount: 8_00, date: addDays(month.start, -1) },
      ]);
      const current = await getMonthSummary();
      expect(current).toEqual({ month, income: 0, expense: 6_00 });
      expect(await getMonthSummary({ date: nextMonthStart })).toMatchObject({
        income: 0,
        expense: 4_00,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

it("збігається з підсумком історії за той самий період", async () => {
  await insert([
    { type: "income", amount: 123_45, date: iso("2026-09-01") },
    { type: "expense", amount: 67_89, date: iso("2026-09-30") },
    { type: "expense", amount: 1_00, date: iso("2026-10-01") },
    { type: "transfer", amount: 500_00, date: iso("2026-09-15") },
  ]);
  const summary = await summaryOf("2026-09-09");
  const history = await listTransactionHistory({
    filters: { from: summary.month.start, to: summary.month.end },
  });
  expect(history.summary).toEqual({ income: summary.income, expense: summary.expense });
});

it("з tx — читає незакомічені дані транзакції викликача", async () => {
  await db.$transaction(async (tx) => {
    await tx.transaction.create({
      data: {
        type: "expense",
        amount: 42_00,
        date: toDbDate(iso("2026-11-11")),
        accountId: card.id,
        categoryId: food.id,
        clientRequestId: randomUUID(),
      },
    });
    expect((await getMonthSummary({ date: iso("2026-11-01") }, tx)).expense).toBe(42_00);
    expect((await getMonthSummary({ date: iso("2026-11-01") })).expense).toBe(0);
  });
});
