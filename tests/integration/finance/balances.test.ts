// Баланси рахунків з SQL-агрегації (roadmap день 13; PRODUCT §10.2, FIN-2, BR-2, Q9, Q11, Q14).
// Транзакції пишуться в тестову БД напряму: сервіс операцій з'явиться на днях 15–18.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  accountBalanceDelta,
  archiveAccount,
  createAccount,
  getAccountBalances,
  listAccountsWithBalances,
  type BalanceMovement,
} from "@/modules/finance";
import { sumAccountMovements } from "@/modules/finance/repository/balance-repository";
import { addDays, todayInKyiv, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";
import { sum, toKopecks, type Kopecks } from "@/shared/money";

import { resetDatabase } from "../reset-database";

const k = (value: number): Kopecks => toKopecks(value);
const D = (value: string) => value as IsoDate;

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let salary: { id: string };

beforeEach(async () => {
  await resetDatabase();
  card = await createAccount({
    name: "Картка",
    kind: "bank",
    openingBalance: k(100_000),
    openingDate: D("2026-12-01"),
  });
  cash = await createAccount({
    name: "Готівка",
    kind: "cash",
    openingBalance: k(5_000),
    openingDate: D("2026-12-01"),
  });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

type Movement = BalanceMovement & { date: IsoDate };

/** Записує транзакцію в БД і повертає її як рух для еталонного розрахунку. */
async function insert(movement: Movement): Promise<Movement> {
  await db.transaction.create({
    data: {
      type: movement.type,
      amount: movement.amount,
      date: toDbDate(movement.date),
      accountId: movement.accountId,
      toAccountId: movement.toAccountId,
      categoryId:
        movement.type === "income" ? salary.id : movement.type === "expense" ? food.id : null,
      clientRequestId: randomUUID(),
    },
  });
  return movement;
}

const income = (accountId: string, amount: number, date = "2026-12-05") =>
  insert({ type: "income", amount: k(amount), accountId, toAccountId: null, date: D(date) });
const expense = (accountId: string, amount: number, date = "2026-12-05") =>
  insert({ type: "expense", amount: k(amount), accountId, toAccountId: null, date: D(date) });
const transfer = (from: string, to: string, amount: number, date = "2026-12-05") =>
  insert({ type: "transfer", amount: k(amount), accountId: from, toAccountId: to, date: D(date) });

const AS_OF = D("2026-12-31");

async function balances(asOf: IsoDate = AS_OF) {
  return getAccountBalances({ asOf });
}

describe("баланс рахунку (PRODUCT §10.2)", () => {
  it("без транзакцій — початковий баланс (FIN-2)", async () => {
    const result = await balances();
    expect(result.get(card.id)).toBe(100_000);
    expect(result.get(cash.id)).toBe(5_000);
  });

  it("від'ємний початковий баланс (Q9)", async () => {
    const credit = await createAccount({
      name: "Кредитка",
      kind: "bank",
      openingBalance: k(-250_000),
      openingDate: D("2026-12-01"),
    });
    await expense(credit.id, 1_000);
    expect((await balances()).get(credit.id)).toBe(-251_000);
  });

  it("дохід збільшує баланс свого рахунку", async () => {
    await income(card.id, 123_456);
    const result = await balances();
    expect(result.get(card.id)).toBe(100_000 + 123_456);
    expect(result.get(cash.id)).toBe(5_000);
  });

  it("витрата зменшує баланс і може зробити його від'ємним", async () => {
    await expense(cash.id, 7_501);
    expect((await balances()).get(cash.id)).toBe(-2_501);
  });

  it("переказ: − на рахунку «звідки», + на рахунку «куди», загальна сума не змінюється (BR-2)", async () => {
    const before = await balances();
    await transfer(card.id, cash.id, 30_000);
    const after = await balances();
    expect(after.get(card.id)).toBe(70_000);
    expect(after.get(cash.id)).toBe(35_000);
    expect(sum([...after.values()])).toBe(sum([...before.values()]));
  });

  it("переказ не потрапляє в доходи чи витрати агрегації (BR-2)", async () => {
    await transfer(card.id, cash.id, 30_000);
    const totals = await sumAccountMovements(AS_OF, db);
    expect(totals.get(card.id)).toEqual({
      income: 0,
      expense: 0,
      transferIn: 0,
      transferOut: 30_000,
    });
    expect(totals.get(cash.id)).toEqual({
      income: 0,
      expense: 0,
      transferIn: 30_000,
      transferOut: 0,
    });
  });

  it("враховуються транзакції з датою ≤ asOf; пізніші — ні (Q11)", async () => {
    await income(card.id, 1_000, "2026-12-10");
    await expense(card.id, 300, "2026-12-11");
    await transfer(cash.id, card.id, 50, "2026-12-12");

    expect((await balances(D("2026-12-09"))).get(card.id)).toBe(100_000);
    expect((await balances(D("2026-12-10"))).get(card.id)).toBe(101_000);
    expect((await balances(D("2026-12-11"))).get(card.id)).toBe(100_700);
    const last = await balances(D("2026-12-12"));
    expect(last.get(card.id)).toBe(100_750);
    expect(last.get(cash.id)).toBe(4_950);
  });

  it("за замовчуванням — сьогодні за Києвом: майбутня транзакція не враховується", async () => {
    const today = todayInKyiv();
    await income(card.id, 1_000, today);
    await income(card.id, 9_000, addDays(today, 1));
    expect((await getAccountBalances()).get(card.id)).toBe(101_000);
  });

  it("транзакція раніше дати початкового балансу враховується (Q14)", async () => {
    await expense(card.id, 2_000, "2026-11-15");
    expect((await balances()).get(card.id)).toBe(98_000);
  });

  it("архівний рахунок має баланс; без includeArchived його немає в списку", async () => {
    await expense(cash.id, 1_000);
    await archiveAccount(cash.id);
    expect((await balances()).get(cash.id)).toBe(4_000);

    const active = await listAccountsWithBalances({ asOf: AS_OF });
    expect(active.map((account) => account.id)).toEqual([card.id]);
    const all = await listAccountsWithBalances({ asOf: AS_OF, includeArchived: true });
    expect(all.find((account) => account.id === cash.id)?.balance).toBe(4_000);
  });

  it("listAccountsWithBalances повертає поля рахунку і баланс", async () => {
    await income(card.id, 500);
    const [first] = await listAccountsWithBalances({ asOf: AS_OF });
    expect(first).toMatchObject({
      id: card.id,
      name: "Картка",
      openingBalance: 100_000,
      openingDate: "2026-12-01",
      balance: 100_500,
    });
  });

  it("агрегат понад межу int4 (2^31 коп.) рахується точно", async () => {
    for (let i = 0; i < 3; i += 1) await income(card.id, 1_000_000_000);
    await expense(card.id, 1_000_000_000);
    await expense(card.id, 1_000_000_000);
    await expense(card.id, 1_000_000_000);
    await expense(card.id, 1);
    for (let i = 0; i < 3; i += 1) await transfer(cash.id, card.id, 1_000_000_000);
    const totals = await sumAccountMovements(AS_OF, db);
    expect(totals.get(card.id)).toEqual({
      income: 3_000_000_000,
      expense: 3_000_000_001,
      transferIn: 3_000_000_000,
      transferOut: 0,
    });
    const result = await balances();
    expect(result.get(card.id)).toBe(100_000 + 3_000_000_000 - 3_000_000_001 + 3_000_000_000);
    expect(result.get(cash.id)).toBe(5_000 - 3_000_000_000);
  });

  it("працює в транзакції викликача (tx)", async () => {
    await income(card.id, 700);
    const result = await db.$transaction((tx) => getAccountBalances({ asOf: AS_OF }, tx));
    expect(result.get(card.id)).toBe(100_700);
  });
});

describe("звірка на тестових даних: SQL-агрегація = еталон за формулою", () => {
  it("кілька рахунків, усі типи операцій, різні дати", async () => {
    const savings = await createAccount({
      name: "Скарбничка",
      kind: "savings",
      openingBalance: k(0),
      openingDate: D("2026-11-01"),
    });
    const accounts = [
      { id: card.id, opening: 100_000 },
      { id: cash.id, opening: 5_000 },
      { id: savings.id, opening: 0 },
    ];

    const movements: Movement[] = [];
    movements.push(await income(card.id, 2_500_000, "2026-11-30"));
    movements.push(await income(cash.id, 1, "2026-12-01"));
    movements.push(await expense(card.id, 45_678, "2026-12-01"));
    movements.push(await expense(card.id, 1_000_000_000, "2026-12-02"));
    movements.push(await expense(cash.id, 9_999, "2026-12-02"));
    movements.push(await transfer(card.id, savings.id, 500_000, "2026-12-03"));
    movements.push(await transfer(savings.id, cash.id, 12_345, "2026-12-03"));
    movements.push(await transfer(cash.id, card.id, 1, "2026-12-04"));
    movements.push(await income(savings.id, 777, "2026-12-04"));
    movements.push(await expense(savings.id, 100, "2026-12-05"));
    movements.push(await transfer(card.id, cash.id, 3_000, "2026-12-05"));
    movements.push(await income(card.id, 1_000_000_000, "2026-12-06"));
    movements.push(await income(card.id, 999_999_999, "2026-12-06"));
    movements.push(await expense(cash.id, 333, "2026-12-07"));
    movements.push(await transfer(savings.id, card.id, 1_000, "2026-12-08"));
    movements.push(await expense(card.id, 12, "2026-12-31"));
    movements.push(await income(cash.id, 50_000, "2027-01-01"));
    movements.push(await transfer(card.id, cash.id, 9_000, "2027-01-02"));
    movements.push(await expense(savings.id, 1, "2027-01-03"));
    movements.push(await income(savings.id, 2, "2027-01-03"));

    for (const asOf of [D("2026-11-29"), D("2026-12-03"), D("2026-12-31"), D("2027-01-03")]) {
      const result = await balances(asOf);
      for (const account of accounts) {
        const expected = sum([
          k(account.opening),
          ...movements
            .filter((movement) => movement.date <= asOf)
            .map((movement) => accountBalanceDelta(movement, account.id)),
        ]);
        expect(result.get(account.id), `${account.id} на ${asOf}`).toBe(expected);
      }
    }

    // Контрольні значення, пораховані вручну, на 31.12.2026.
    const final = await balances(D("2026-12-31"));
    expect(final.get(card.id)).toBe(
      100_000 +
        2_500_000 -
        45_678 -
        1_000_000_000 -
        500_000 +
        1 -
        3_000 +
        1_000_000_000 +
        999_999_999 +
        1_000 -
        12,
    );
    expect(final.get(cash.id)).toBe(5_000 + 1 - 9_999 + 12_345 - 1 + 3_000 - 333);
    expect(final.get(savings.id)).toBe(500_000 - 12_345 + 777 - 100 - 1_000);
  });
});
