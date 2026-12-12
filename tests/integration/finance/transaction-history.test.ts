// Історія операцій (roadmap день 16; FIN-6, BR-2, BR-15; TECHNICAL_PLAN §15): курсорна пагінація
// «дата + id» без пропусків і дублів, межі сторінок усередині дня з однаковими датами, підсумки
// днів за весь день без переказів, архівні рахунки й категорії лишаються в історії.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  archiveAccount,
  archiveCategory,
  HISTORY_PAGE_SIZE,
  listTransactionHistory,
  parseHistoryCursor,
  type HistoryItem,
} from "@/modules/finance";
import { findHistoryItems } from "@/modules/finance/repository/transaction-history-repository";
import { addDays, isoDateFromParts, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const START = isoDateFromParts(2026, 12, 8);

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let cafe: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2026, 1, 1));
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
  toAccountId?: string | null;
  categoryId?: string | null;
  description?: string | null;
};

/** Вставляє операції одним запитом; id — uuid v7 (генерує Prisma Client). */
async function insert(rows: Row[]): Promise<void> {
  await db.transaction.createMany({
    data: rows.map((row) => ({
      type: row.type,
      amount: row.amount,
      date: toDbDate(row.date),
      accountId: row.accountId ?? card.id,
      toAccountId: row.toAccountId ?? null,
      categoryId: row.type === "transfer" ? null : (row.categoryId ?? food.id),
      description: row.description ?? null,
      clientRequestId: randomUUID(),
    })),
  });
}

/** Усі операції, як їх має показати історія: дата спадно, далі id спадно. */
async function expectedOrder(): Promise<{ id: string; date: IsoDate }[]> {
  const rows = await db.$queryRaw<{ id: string; date: Date }[]>`
    SELECT "id"::text AS "id", "date" FROM "Transaction" ORDER BY "date" DESC, "id" DESC`;
  return rows.map((row) => ({
    id: row.id,
    date: isoDateFromParts(
      row.date.getUTCFullYear(),
      row.date.getUTCMonth() + 1,
      row.date.getUTCDate(),
    ),
  }));
}

/** Гортає історію до кінця сторінками `limit`. */
async function scrollAll(
  limit?: number,
): Promise<{ pages: HistoryItem[][]; items: HistoryItem[] }> {
  const pages: HistoryItem[][] = [];
  let cursor: string | null = null;
  do {
    const page = await listTransactionHistory({
      cursor: cursor === null ? null : parseHistoryCursor(cursor),
      limit,
    });
    pages.push(page.items);
    cursor = page.nextCursor;
    expect(pages.length).toBeLessThan(100);
  } while (cursor !== null);
  return { pages, items: pages.flat() };
}

describe("listTransactionHistory — пагінація", () => {
  it("порожня база — порожня сторінка без курсора", async () => {
    await expect(listTransactionHistory()).resolves.toEqual({
      items: [],
      dayTotals: {},
      nextCursor: null,
      summary: { income: 0, expense: 0 },
    });
  });

  it("130 операцій (по кілька на день) гортаються до кінця без пропусків і дублів", async () => {
    const rows: Row[] = Array.from({ length: 130 }, (_, index) => ({
      type: index % 7 === 0 ? "income" : "expense",
      categoryId: index % 7 === 0 ? salary.id : index % 2 ? cafe.id : food.id,
      amount: 100 + index,
      // 1–5 операцій на день, щоб межі сторінок припадали і на середину дня.
      date: addDays(START, -Math.floor(index / 3)),
    }));
    await insert(rows);

    const { pages, items } = await scrollAll();
    expect(pages.map((page) => page.length)).toEqual([50, 50, 30]);
    expect(items.map(({ id, date }) => ({ id, date }))).toEqual(await expectedOrder());
    expect(new Set(items.map((item) => item.id)).size).toBe(130);
  });

  it("усі операції однієї дати — сторінки ріжуться за id, без втрат", async () => {
    await insert(
      Array.from({ length: 23 }, (_, index) => ({
        type: "expense" as const,
        amount: 500 + index,
        date: START,
      })),
    );
    const { pages, items } = await scrollAll(5);
    expect(pages.map((page) => page.length)).toEqual([5, 5, 5, 5, 3]);
    expect(items.map((item) => item.id)).toEqual((await expectedOrder()).map((row) => row.id));
  });

  it("рівно повна сторінка — без курсора наступної", async () => {
    await insert(
      Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) => ({
        type: "expense" as const,
        amount: 100,
        date: addDays(START, -index),
      })),
    );
    const page = await listTransactionHistory();
    expect(page.items).toHaveLength(HISTORY_PAGE_SIZE);
    expect(page.nextCursor).toBeNull();
  });

  it("на один запис більше за сторінку — курсор останнього показаного", async () => {
    await insert(
      Array.from({ length: 4 }, (_, index) => ({
        type: "expense" as const,
        amount: 100,
        date: addDays(START, -index),
      })),
    );
    const page = await listTransactionHistory({ limit: 3 });
    const last = page.items.at(-1);
    expect(page.nextCursor).toBe(`${last?.date}_${last?.id}`);
    const next = await listTransactionHistory({
      cursor: parseHistoryCursor(page.nextCursor ?? ""),
      limit: 3,
    });
    expect(next.items.map((item) => item.date)).toEqual([addDays(START, -3)]);
    expect(next.nextCursor).toBeNull();
  });

  it("операція, додана після завантаження першої сторінки, не ламає продовження", async () => {
    await insert(
      Array.from({ length: 6 }, (_, index) => ({
        type: "expense" as const,
        amount: 100,
        date: addDays(START, -index),
      })),
    );
    const first = await listTransactionHistory({ limit: 3 });
    // Нова операція новіша за все показане — у продовженні її немає, порядок решти той самий.
    await insert([{ type: "expense", amount: 999, date: START }]);
    const second = await listTransactionHistory({
      cursor: parseHistoryCursor(first.nextCursor ?? ""),
      limit: 3,
    });
    expect(second.items.map((item) => item.date)).toEqual([
      addDays(START, -3),
      addDays(START, -4),
      addDays(START, -5),
    ]);
  });

  it("курсор у майбутньому й у минулому за межами даних", async () => {
    await insert([{ type: "expense", amount: 100, date: START }]);
    const [stored] = await expectedOrder();
    const future = await listTransactionHistory({
      cursor: { date: addDays(START, 1), id: stored?.id ?? "" },
    });
    expect(future.items).toHaveLength(1);
    const past = await listTransactionHistory({
      cursor: { date: addDays(START, -1), id: stored?.id ?? "" },
    });
    expect(past.items).toEqual([]);
    expect(past.nextCursor).toBeNull();
  });

  it("розмір сторінки поза 1–200 — RangeError", async () => {
    await expect(listTransactionHistory({ limit: 0 })).rejects.toBeInstanceOf(RangeError);
    await expect(listTransactionHistory({ limit: 201 })).rejects.toBeInstanceOf(RangeError);
    await expect(listTransactionHistory({ limit: 1.5 })).rejects.toBeInstanceOf(RangeError);
  });
});

describe("listTransactionHistory — дані рядка й підсумки днів", () => {
  it("назви рахунків, категорії з батьком, переказ — з рахунком «куди»", async () => {
    await insert([
      { type: "expense", amount: 9_500, date: START, categoryId: cafe.id, description: "Кава" },
      { type: "income", amount: 6_200_000, date: addDays(START, -1), categoryId: salary.id },
      {
        type: "transfer",
        amount: 200_000,
        date: addDays(START, -2),
        accountId: card.id,
        toAccountId: cash.id,
      },
    ]);
    const { items } = await listTransactionHistory();
    expect(items).toMatchObject([
      {
        type: "expense",
        amount: 9_500,
        date: START,
        description: "Кава",
        account: { id: card.id, name: "Картка" },
        toAccount: null,
        category: { id: cafe.id, name: "Кафе", parentId: food.id, parentName: "Продукти" },
      },
      {
        type: "income",
        description: null,
        category: { id: salary.id, name: "Зарплата", parentId: null, parentName: null },
      },
      {
        type: "transfer",
        account: { name: "Картка" },
        toAccount: { id: cash.id, name: "Готівка" },
        category: null,
      },
    ]);
  });

  it("підсумок дня — доходи − витрати за весь день, без переказів, і поза сторінкою", async () => {
    await insert([
      { type: "income", amount: 6_200_000, date: START, categoryId: salary.id },
      { type: "expense", amount: 128_460, date: START },
      { type: "expense", amount: 9_500, date: START, categoryId: cafe.id },
      { type: "transfer", amount: 200_000, date: START, toAccountId: cash.id },
      { type: "expense", amount: 64_000, date: addDays(START, -1) },
      { type: "transfer", amount: 50_000, date: addDays(START, -2), toAccountId: cash.id },
    ]);
    // Сторінка з 2 записів містить лише частину дня START — підсумок однаково за весь день.
    const first = await listTransactionHistory({ limit: 2 });
    expect(first.items.every((item) => item.date === START)).toBe(true);
    expect(first.dayTotals).toEqual({ [START]: 6_200_000 - 128_460 - 9_500 });

    const all = await listTransactionHistory();
    expect(all.dayTotals).toEqual({
      [START]: 6_062_040,
      [addDays(START, -1)]: -64_000,
      // День лише з переказом — нуль (переказ не дохід і не витрата, BR-2).
      [addDays(START, -2)]: 0,
    });
  });

  it("операції з архівним рахунком і категорією лишаються в історії (BR-15)", async () => {
    await insert([{ type: "expense", amount: 100, date: START, accountId: cash.id }]);
    await archiveAccount(cash.id);
    await archiveCategory(food.id);
    const { items } = await listTransactionHistory();
    expect(items).toMatchObject([{ account: { name: "Готівка" }, category: { name: "Продукти" } }]);
  });
});

describe("findHistoryItems — репозиторій", () => {
  it("курсор: раніші дати й та сама дата з меншим id", async () => {
    await insert([
      { type: "expense", amount: 1, date: START },
      { type: "expense", amount: 2, date: START },
      { type: "expense", amount: 3, date: START },
      { type: "expense", amount: 4, date: addDays(START, -1) },
    ]);
    const order = await expectedOrder();
    const middle = order[1];
    if (!middle) throw new Error("немає даних");
    const rest = await findHistoryItems({ date: middle.date, id: middle.id }, 10);
    expect(rest.map((item) => item.id)).toEqual(order.slice(2).map((row) => row.id));
  });
});
