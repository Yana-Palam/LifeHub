// Server Actions переказу (roadmap день 19; TECHNICAL_PLAN §5) з тестовою БД: ввід форми (рядки) →
// Zod → сервіс → `ActionResult`. Сесія й кеш Next.js замінено моками, решта — справжня.
// Перевіряє: переказ зберігається й змінює баланси обох рахунків; повтор ключа не дублює (§10);
// той самий рахунок відхиляється (BR-14); ключ доходу/витрати не повертає їх як переказ.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTransactionAction,
  createTransferAction,
  deleteTransactionAction,
  updateTransferAction,
} from "@/modules/finance/actions/transactions";
import { getAccountBalances, TRANSFER_MESSAGES } from "@/modules/finance";
import { isoDateFromParts, toDbDate } from "@/shared/dates";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/shared/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const DATE = isoDateFromParts(2026, 12, 5);

let card: { id: string };
let cash: { id: string };

beforeEach(async () => {
  mocks.requireUser.mockReset().mockResolvedValue({ id: "user" });
  mocks.revalidatePath.mockReset();
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2026, 12, 1));
  card = await db.account.create({
    data: { name: "Картка", kind: "bank", openingBalance: 100_000, openingDate, sortOrder: 0 },
  });
  cash = await db.account.create({
    data: { name: "Готівка", kind: "cash", openingDate, sortOrder: 1 },
  });
});

afterAll(async () => {
  await db.$disconnect();
});

function form(overrides: Record<string, unknown> = {}) {
  return {
    amount: "1 250,50",
    date: DATE,
    accountId: card.id,
    toAccountId: cash.id,
    description: " Банкомат ",
    clientRequestId: randomUUID(),
    ...overrides,
  };
}

async function balances() {
  const all = await getAccountBalances({ asOf: DATE });
  return { card: all.get(card.id), cash: all.get(cash.id) };
}

describe("createTransferAction (день 19)", () => {
  it("зберігає один переказ, змінює обидва баланси, оновлює сторінки", async () => {
    const result = await createTransferAction(form());
    expect(result).toEqual({
      ok: true,
      data: {
        id: expect.any(String),
        type: "transfer",
        amount: 125_050,
        accountId: card.id,
        toAccountId: cash.id,
        accountBalance: 100_000 - 125_050,
      },
    });
    expect(await db.transaction.count()).toBe(1);
    expect(await balances()).toEqual({ card: 100_000 - 125_050, cash: 125_050 });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
  });

  it("повторне надсилання з тим самим ключем не дублює (TECHNICAL_PLAN §10)", async () => {
    const values = form();
    const first = await createTransferAction(values);
    const second = await createTransferAction(values);
    expect(second).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
  });

  it("той самий рахунок — помилка поля «куди» (BR-14), запису немає", async () => {
    const result = await createTransferAction(form({ toAccountId: card.id }));
    expect(result).toMatchObject({
      ok: false,
      error: { fieldErrors: { toAccountId: [TRANSFER_MESSAGES.sameAccount] } },
    });
    expect(await db.transaction.count()).toBe(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ключ уже належить витраті — конфлікт, витрата не повертається як переказ", async () => {
    const category = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
    const clientRequestId = randomUUID();
    const expense = await createTransactionAction({
      type: "expense",
      amount: "100",
      date: DATE,
      accountId: card.id,
      categoryId: category.id,
      description: "",
      clientRequestId,
    });
    expect(expense.ok).toBe(true);
    const result = await createTransferAction(form({ clientRequestId }));
    expect(result).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await db.transaction.count()).toBe(1);
  });

  it("без сесії — помилка до звернення до БД", async () => {
    mocks.requireUser.mockRejectedValue(new Error("unauthorized"));
    await expect(createTransferAction(form())).rejects.toThrow("unauthorized");
    expect(await db.transaction.count()).toBe(0);
  });
});

describe("updateTransferAction і видалення переказу (день 19)", () => {
  it("змінює суму й напрямок; ключ і тип з вводу ігноруються", async () => {
    const created = await createTransferAction(form());
    if (!created.ok) throw new Error("переказ не створено");
    const result = await updateTransferAction(created.data.id, {
      ...form({ amount: "500", accountId: cash.id, toAccountId: card.id }),
      type: "expense",
    });
    expect(result).toMatchObject({
      ok: true,
      data: { type: "transfer", amount: 50_000, accountId: cash.id, toAccountId: card.id },
    });
    expect(await balances()).toEqual({ card: 150_000, cash: -50_000 });
  });

  it("той самий рахунок — помилка поля, дані не змінено", async () => {
    const created = await createTransferAction(form());
    if (!created.ok) throw new Error("переказ не створено");
    const result = await updateTransferAction(created.data.id, form({ toAccountId: card.id }));
    expect(result).toMatchObject({
      ok: false,
      error: { fieldErrors: { toAccountId: [TRANSFER_MESSAGES.sameAccount] } },
    });
    expect(await balances()).toEqual({ card: 100_000 - 125_050, cash: 125_050 });
  });

  it("видалення переказу повертає обидва баланси", async () => {
    const created = await createTransferAction(form());
    if (!created.ok) throw new Error("переказ не створено");
    const deleted = await deleteTransactionAction(created.data.id);
    expect(deleted).toMatchObject({ ok: true, data: { type: "transfer", amount: 125_050 } });
    expect(await balances()).toEqual({ card: 100_000, cash: 0 });
  });
});
