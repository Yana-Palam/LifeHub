// Фільтри історії (roadmap день 20; FIN-7, BR-2, BR-15; PRODUCT §10.2): період, рахунок (перекази
// в обидва боки), категорія з підкатегоріями, тип, пошук за описом без урахування регістру й
// апострофа; комбінації фільтрів, курсорна пагінація з фільтрами, підсумки днів і набору.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  archiveAccount,
  listTransactionHistory,
  parseHistoryCursor,
  type HistoryFilters,
  type HistoryItem,
} from "@/modules/finance";
import { addDays, isoDateFromParts, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const START = isoDateFromParts(2026, 12, 8);

let card: { id: string };
let cash: { id: string };
let savings: { id: string };
let food: { id: string };
let cafe: { id: string };
let transport: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2026, 1, 1));
  card = await db.account.create({ data: { name: "Картка", kind: "bank", openingDate } });
  cash = await db.account.create({ data: { name: "Готівка", kind: "cash", openingDate } });
  savings = await db.account.create({ data: { name: "Скарбничка", kind: "savings", openingDate } });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
  cafe = await db.category.create({ data: { name: "Кафе", kind: "expense", parentId: food.id } });
  transport = await db.category.create({ data: { name: "Транспорт", kind: "expense" } });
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
  toAccountId?: string | null;
  categoryId?: string | null;
  description?: string | null;
};

/** Вставляє операції по одній (id — uuid v7 у порядку вставки) і повертає їхні id. */
async function insert(rows: Row[]): Promise<string[]> {
  const ids: string[] = [];
  for (const row of rows) {
    const created = await db.transaction.create({
      data: {
        type: row.type,
        amount: row.amount,
        date: toDbDate(row.date),
        accountId: row.accountId ?? card.id,
        toAccountId: row.type === "transfer" ? (row.toAccountId ?? cash.id) : null,
        categoryId: row.type === "transfer" ? null : (row.categoryId ?? food.id),
        description: row.description ?? null,
        clientRequestId: randomUUID(),
      },
      select: { id: true },
    });
    ids.push(created.id);
  }
  return ids;
}

/** Гортає відфільтровану історію до кінця сторінками `limit`. */
async function scrollAll(
  filters: HistoryFilters,
  limit?: number,
): Promise<{ pages: HistoryItem[][]; items: HistoryItem[] }> {
  const pages: HistoryItem[][] = [];
  let cursor: string | null = null;
  do {
    const page = await listTransactionHistory({
      cursor: cursor === null ? null : parseHistoryCursor(cursor),
      limit,
      filters,
    });
    pages.push(page.items);
    cursor = page.nextCursor;
    expect(pages.length).toBeLessThan(100);
  } while (cursor !== null);
  return { pages, items: pages.flat() };
}

/** Описи знайдених операцій (у порядку історії). */
async function descriptions(filters: HistoryFilters): Promise<(string | null)[]> {
  const { items } = await scrollAll(filters);
  return items.map((item) => item.description);
}

/** Набір із різних типів, рахунків, категорій і дат — описи однозначно називають рядок. */
async function insertSample(): Promise<void> {
  await insert([
    { type: "expense", amount: 9_500, date: START, categoryId: cafe.id, description: "Кава" },
    { type: "expense", amount: 128_460, date: START, categoryId: food.id, description: "Продукти" },
    {
      type: "expense",
      amount: 64_000,
      date: addDays(START, -1),
      accountId: cash.id,
      categoryId: transport.id,
      description: "Таксі",
    },
    {
      type: "income",
      amount: 6_200_000,
      date: addDays(START, -2),
      categoryId: salary.id,
      description: "Зарплата",
    },
    {
      type: "transfer",
      amount: 200_000,
      date: addDays(START, -3),
      accountId: card.id,
      toAccountId: cash.id,
      description: "Зняття готівки",
    },
    {
      type: "transfer",
      amount: 50_000,
      date: addDays(START, -4),
      accountId: cash.id,
      toAccountId: savings.id,
      description: "У скарбничку",
    },
    {
      type: "expense",
      amount: 4_500,
      date: addDays(START, -30),
      accountId: cash.id,
      categoryId: cafe.id,
      description: "Кава з собою",
    },
  ]);
}

describe("фільтри історії — кожен окремо", () => {
  beforeEach(insertSample);

  it("без фільтрів — усі операції", async () => {
    expect(await descriptions({})).toHaveLength(7);
  });

  it.each([
    ["income", ["Зарплата"]],
    // Однакова дата — новіша вставка вище (id спадно).
    ["expense", ["Продукти", "Кава", "Таксі", "Кава з собою"]],
    ["transfer", ["Зняття готівки", "У скарбничку"]],
  ] as const)("тип %s", async (type, expected) => {
    expect(await descriptions({ type })).toEqual(expected);
  });

  it("період — межі включно", async () => {
    expect(await descriptions({ from: addDays(START, -2), to: addDays(START, -1) })).toEqual([
      "Таксі",
      "Зарплата",
    ]);
    expect(await descriptions({ from: START, to: START })).toEqual(["Продукти", "Кава"]);
  });

  it("лише початок або лише кінець періоду", async () => {
    expect(await descriptions({ from: addDays(START, -1) })).toEqual(["Продукти", "Кава", "Таксі"]);
    expect(await descriptions({ to: addDays(START, -4) })).toEqual([
      "У скарбничку",
      "Кава з собою",
    ]);
  });

  it("період без операцій — порожньо", async () => {
    const page = await listTransactionHistory({
      filters: { from: addDays(START, 1), to: addDays(START, 10) },
    });
    expect(page).toEqual({
      items: [],
      dayTotals: {},
      nextCursor: null,
      summary: { income: 0, expense: 0 },
    });
  });

  it("рахунок — доходи й витрати на ньому і перекази в обидва боки", async () => {
    expect(await descriptions({ accountId: cash.id })).toEqual([
      "Таксі",
      "Зняття готівки", // «куди» — Готівка
      "У скарбничку", // «звідки» — Готівка
      "Кава з собою",
    ]);
    expect(await descriptions({ accountId: savings.id })).toEqual(["У скарбничку"]);
  });

  it("батьківська категорія включає підкатегорії, підкатегорія — лише себе", async () => {
    expect(await descriptions({ categoryId: food.id })).toEqual([
      "Продукти",
      "Кава",
      "Кава з собою",
    ]);
    expect(await descriptions({ categoryId: cafe.id })).toEqual(["Кава", "Кава з собою"]);
    expect(await descriptions({ categoryId: salary.id })).toEqual(["Зарплата"]);
  });

  it("невідомі рахунок чи категорія — порожньо", async () => {
    expect(await descriptions({ accountId: randomUUID() })).toEqual([]);
    expect(await descriptions({ categoryId: randomUUID() })).toEqual([]);
  });

  it("пошук — частина опису без урахування регістру (кирилиця)", async () => {
    expect(await descriptions({ query: "КАВ" })).toEqual(["Кава", "Кава з собою"]);
    expect(await descriptions({ query: "готів" })).toEqual(["Зняття готівки"]);
    expect(await descriptions({ query: "немає такого" })).toEqual([]);
  });
});

describe("пошук за описом", () => {
  it("апостроф будь-яким знаком знаходить усі три написання (PRODUCT Q15)", async () => {
    await insert([
      { type: "expense", amount: 1, date: START, description: "Здоровʼя мами" },
      { type: "expense", amount: 2, date: START, description: "здоров'я" },
      { type: "expense", amount: 3, date: START, description: "ЗДОРОВ’Я" },
      { type: "expense", amount: 4, date: START, description: "Здоровя" },
    ]);
    for (const query of ["здоров'я", "Здоров’я", "здоровʼя"]) {
      expect((await descriptions({ query })).sort()).toEqual(
        ["Здоровʼя мами", "здоров'я", "ЗДОРОВ’Я"].sort(),
      );
    }
  });

  it("% і _ — звичайні символи, а не шаблон", async () => {
    await insert([
      { type: "expense", amount: 1, date: START, description: "Знижка 100%" },
      { type: "expense", amount: 2, date: START, description: "Знижка 1000" },
      { type: "expense", amount: 3, date: START, description: "a_b" },
      { type: "expense", amount: 4, date: START, description: "axb" },
      { type: "expense", amount: 5, date: START, description: "шлях\\до" },
    ]);
    expect(await descriptions({ query: "100%" })).toEqual(["Знижка 100%"]);
    expect(await descriptions({ query: "%" })).toEqual(["Знижка 100%"]);
    expect(await descriptions({ query: "a_b" })).toEqual(["a_b"]);
    expect(await descriptions({ query: "\\" })).toEqual(["шлях\\до"]);
  });

  it("операції без опису пошук не знаходить", async () => {
    await insert([{ type: "expense", amount: 1, date: START, description: null }]);
    expect(await descriptions({ query: "Продукти" })).toEqual([]);
  });
});

describe("комбінації фільтрів", () => {
  beforeEach(insertSample);

  it("рахунок + тип: перекази готівки", async () => {
    expect(await descriptions({ accountId: cash.id, type: "transfer" })).toEqual([
      "Зняття готівки",
      "У скарбничку",
    ]);
  });

  it("рахунок + категорія + період + пошук", async () => {
    expect(
      await descriptions({
        accountId: cash.id,
        categoryId: food.id,
        from: addDays(START, -60),
        to: START,
        query: "кава",
      }),
    ).toEqual(["Кава з собою"]);
    expect(await descriptions({ accountId: card.id, categoryId: food.id, query: "кава" })).toEqual([
      "Кава",
    ]);
    expect(
      await descriptions({ categoryId: cafe.id, from: addDays(START, -10), to: START }),
    ).toEqual(["Кава"]);
  });

  it("категорія + тип «переказ» — порожньо (у переказу немає категорії, BR-13)", async () => {
    expect(await descriptions({ categoryId: food.id, type: "transfer" })).toEqual([]);
  });

  it("категорія + тип іншого виду — порожньо", async () => {
    expect(await descriptions({ categoryId: salary.id, type: "expense" })).toEqual([]);
  });

  it("архівний рахунок фільтрується як звичайний (BR-15)", async () => {
    await archiveAccount(savings.id);
    expect(await descriptions({ accountId: savings.id })).toEqual(["У скарбничку"]);
  });
});

describe("пагінація з фільтрами", () => {
  it("гортання без пропусків і дублів; у кожному рядку — лише відфільтроване", async () => {
    const rows: Row[] = Array.from({ length: 120 }, (_, index) => ({
      type: index % 5 === 0 ? "transfer" : "expense",
      accountId: index % 3 === 0 ? cash.id : card.id,
      toAccountId: index % 3 === 0 ? card.id : savings.id,
      categoryId: index % 2 ? cafe.id : transport.id,
      amount: 100 + index,
      // Кілька операцій на день — межі сторінок припадають на середину дня.
      date: addDays(START, -Math.floor(index / 4)),
      description: index % 4 === 0 ? `Кава ${index}` : `Інше ${index}`,
    }));
    await insert(rows);
    const filters: HistoryFilters = { accountId: card.id, type: "expense" };
    const expected = await db.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "Transaction"
      WHERE "type" = 'expense' AND ("accountId" = ${card.id}::uuid OR "toAccountId" = ${card.id}::uuid)
      ORDER BY "date" DESC, "id" DESC`;
    expect(expected.length).toBeGreaterThan(20);

    const { pages, items } = await scrollAll(filters, 7);
    expect(pages.slice(0, -1).every((page) => page.length === 7)).toBe(true);
    expect(items.map((item) => item.id)).toEqual(expected.map((row) => row.id));
    expect(items.every((item) => item.type === "expense" && item.account.id === card.id)).toBe(
      true,
    );
  });

  it("пошук + період з пагінацією", async () => {
    await insert(
      Array.from({ length: 30 }, (_, index) => ({
        type: "expense" as const,
        amount: 100,
        date: addDays(START, -index),
        description: index % 2 ? "кава" : "чай",
      })),
    );
    const filters: HistoryFilters = { query: "КАВА", from: addDays(START, -20), to: START };
    const { pages, items } = await scrollAll(filters, 4);
    // Непарні дні в межах 0…20 — 10 операцій.
    expect(items).toHaveLength(10);
    expect(pages.map((page) => page.length)).toEqual([4, 4, 2]);
    expect(new Set(items.map((item) => item.id)).size).toBe(10);
  });
});

describe("підсумки з фільтрами", () => {
  it("підсумок дня — лише операції, що пройшли фільтр, за весь день", async () => {
    await insert([
      { type: "income", amount: 6_200_000, date: START, categoryId: salary.id },
      { type: "expense", amount: 9_500, date: START, categoryId: cafe.id },
      { type: "expense", amount: 1_000, date: START, categoryId: cafe.id },
      { type: "expense", amount: 64_000, date: START, categoryId: transport.id },
      { type: "transfer", amount: 200_000, date: START },
    ]);
    // Сторінка з 1 запису — підсумок однаково за весь день серед відфільтрованих.
    const page = await listTransactionHistory({ limit: 1, filters: { categoryId: food.id } });
    expect(page.items).toHaveLength(1);
    expect(page.dayTotals).toEqual({ [START]: -10_500 });

    const byAccount = await listTransactionHistory({ filters: { accountId: card.id } });
    expect(byAccount.dayTotals).toEqual({ [START]: 6_200_000 - 9_500 - 1_000 - 64_000 });

    const transfers = await listTransactionHistory({ filters: { type: "transfer" } });
    expect(transfers.dayTotals).toEqual({ [START]: 0 });
  });

  it("summary — доходи й витрати всього відфільтрованого набору, без переказів; далі — null", async () => {
    await insertSample();
    const all = await listTransactionHistory({ limit: 2 });
    expect(all.summary).toEqual({ income: 6_200_000, expense: 9_500 + 128_460 + 64_000 + 4_500 });
    const next = await listTransactionHistory({
      limit: 2,
      cursor: parseHistoryCursor(all.nextCursor ?? ""),
    });
    expect(next.summary).toBeNull();

    const cashOnly = await listTransactionHistory({ filters: { accountId: cash.id } });
    expect(cashOnly.summary).toEqual({ income: 0, expense: 64_000 + 4_500 });

    const coffee = await listTransactionHistory({ filters: { query: "кава" } });
    expect(coffee.summary).toEqual({ income: 0, expense: 9_500 + 4_500 });

    const transfers = await listTransactionHistory({ filters: { type: "transfer" } });
    expect(transfers.summary).toEqual({ income: 0, expense: 0 });

    // Період: лише операції в межах дат (включно).
    const recent = await listTransactionHistory({
      filters: { from: addDays(START, -2), to: addDays(START, -1) },
    });
    expect(recent.summary).toEqual({ income: 6_200_000, expense: 64_000 });

    // Тип «Доходи» — витрат у наборі немає.
    const incomeOnly = await listTransactionHistory({ filters: { type: "income" } });
    expect(incomeOnly.summary).toEqual({ income: 6_200_000, expense: 0 });
  });
});
