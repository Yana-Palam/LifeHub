// Фінансовий огляд Dashboard (roadmap день 23; DSH-1, DSH-2, PRODUCT §10.2, BR-2, BR-15, Q11, Q14):
// загальний баланс — лише неархівні рахунки на сьогодні, перекази його не змінюють, майбутні дати
// — у баланс у свій день, а в підсумок місяця — одразу; суми збігаються з історією й рахунками.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { getFinanceOverview } from "@/modules/dashboard";
import {
  archiveAccount,
  listAccountsWithBalances,
  listTransactionHistory,
} from "@/modules/finance";
import { addDays, isoDateFromParts, toDbDate, toIsoDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const iso = toIsoDate;
/** «Сьогодні» посеред місяця: 15.04.2026. */
const TODAY = iso("2026-04-15");

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2020, 1, 1));
  card = await db.account.create({
    data: { name: "Картка", kind: "bank", openingBalance: 1_000_00, openingDate },
  });
  cash = await db.account.create({
    data: { name: "Готівка", kind: "cash", openingBalance: 200_50, openingDate },
  });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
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
  toAccountId?: string;
};

async function insert(rows: Row[]): Promise<void> {
  for (const row of rows) {
    await db.transaction.create({
      data: {
        type: row.type,
        amount: row.amount,
        date: toDbDate(row.date),
        accountId: row.accountId ?? card.id,
        toAccountId: row.type === "transfer" ? (row.toAccountId ?? cash.id) : null,
        categoryId: row.type === "transfer" ? null : row.type === "income" ? salary.id : food.id,
        clientRequestId: randomUUID(),
      },
    });
  }
}

describe("загальний баланс (DSH-1)", () => {
  it("без операцій — сума початкових балансів активних рахунків", async () => {
    expect(await getFinanceOverview({ today: TODAY })).toMatchObject({
      total: 1_200_50,
      count: 2,
    });
  });

  it("без рахунків — 0 і жодного рахунку", async () => {
    await db.account.deleteMany();
    expect(await getFinanceOverview({ today: TODAY })).toMatchObject({ total: 0, count: 0 });
  });

  it("доходи збільшують, витрати зменшують, переказ між своїми рахунками не змінює (BR-2)", async () => {
    await insert([
      { type: "income", amount: 500_00, date: iso("2026-04-01") },
      { type: "expense", amount: 123_45, date: iso("2026-04-10"), accountId: cash.id },
      { type: "transfer", amount: 300_00, date: iso("2026-04-12") },
    ]);
    expect(await getFinanceOverview({ today: TODAY })).toMatchObject({
      total: 1_200_50 + 500_00 - 123_45,
      count: 2,
    });
  });

  it("архівний рахунок не входить у баланс, але його операції — у підсумок місяця (BR-15)", async () => {
    await insert([
      { type: "expense", amount: 50_00, date: iso("2026-04-03"), accountId: cash.id },
      { type: "income", amount: 70_00, date: iso("2026-04-04"), accountId: cash.id },
    ]);
    await archiveAccount(cash.id);
    const overview = await getFinanceOverview({ today: TODAY });
    expect(overview).toMatchObject({ total: 1_000_00, count: 1 });
    expect(overview.month).toMatchObject({ income: 70_00, expense: 50_00 });
  });

  it("переказ на архівний рахунок зменшує загальний баланс активних рахунків", async () => {
    await insert([{ type: "transfer", amount: 100_00, date: iso("2026-04-05") }]);
    await archiveAccount(cash.id);
    expect(await getFinanceOverview({ today: TODAY })).toMatchObject({
      total: 900_00,
      count: 1,
    });
  });

  it("від'ємний загальний баланс показується як є (Q9)", async () => {
    await insert([{ type: "expense", amount: 2_000_00, date: iso("2026-04-02") }]);
    expect((await getFinanceOverview({ today: TODAY })).total).toBe(1_200_50 - 2_000_00);
  });

  it("збігається із сумою балансів сторінки рахунків", async () => {
    await insert([
      { type: "income", amount: 10_01, date: iso("2026-03-31") },
      { type: "expense", amount: 3_33, date: iso("2026-04-15"), accountId: cash.id },
      {
        type: "transfer",
        amount: 7_00,
        date: iso("2026-04-14"),
        accountId: cash.id,
        toAccountId: card.id,
      },
    ]);
    const accounts = await listAccountsWithBalances({ asOf: TODAY });
    const expected = accounts.reduce((total, account) => total + account.balance, 0);
    expect((await getFinanceOverview({ today: TODAY })).total).toBe(expected);
  });
});

describe("майбутні дати", () => {
  it("завтрашня витрата не входить у баланс сьогодні (Q14), але входить у підсумок місяця (Q11)", async () => {
    await insert([{ type: "expense", amount: 40_00, date: addDays(TODAY, 1) }]);
    const overview = await getFinanceOverview({ today: TODAY });
    expect(overview.total).toBe(1_200_50);
    expect(overview.month.expense).toBe(40_00);
    // Наступного дня — уже в балансі.
    expect((await getFinanceOverview({ today: addDays(TODAY, 1) })).total).toBe(1_160_50);
  });
});

describe("доходи й витрати місяця (DSH-2)", () => {
  it("лише поточний місяць за датою «сьогодні», без переказів (BR-2)", async () => {
    await insert([
      { type: "income", amount: 5_000_00, date: iso("2026-04-01") },
      { type: "expense", amount: 1_234_56, date: iso("2026-04-30") },
      { type: "transfer", amount: 2_000_00, date: iso("2026-04-10") },
      { type: "expense", amount: 11_00, date: iso("2026-03-31") },
      { type: "income", amount: 22_00, date: iso("2026-05-01") },
    ]);
    const { month } = await getFinanceOverview({ today: TODAY });
    expect(month).toEqual({
      month: { start: iso("2026-04-01"), end: iso("2026-04-30") },
      income: 5_000_00,
      expense: 1_234_56,
    });
  });

  it("збігаються з підсумком історії за місяць («дані збігаються з історією»)", async () => {
    await insert([
      { type: "income", amount: 123_45, date: iso("2026-04-02") },
      { type: "expense", amount: 67_89, date: iso("2026-04-29"), accountId: cash.id },
      { type: "expense", amount: 1_00, date: iso("2026-05-01") },
      { type: "transfer", amount: 500_00, date: iso("2026-04-15") },
    ]);
    const { month } = await getFinanceOverview({ today: TODAY });
    const history = await listTransactionHistory({
      filters: { from: month.month.start, to: month.month.end },
    });
    expect(history.summary).toEqual({ income: month.income, expense: month.expense });
  });

  it("без «сьогодні» — поточний місяць за Києвом", async () => {
    const overview = await getFinanceOverview();
    expect(overview.month.month.start.endsWith("-01")).toBe(true);
    expect(overview).toMatchObject({ total: 1_200_50, count: 2 });
  });
});
