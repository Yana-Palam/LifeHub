// Зміна переказу (roadmap день 19; USER_FLOWS §4; BR-2, BR-12, BR-14, BR-15, PRODUCT Q17):
// `updateTransfer` змінює суму, дату, рахунки й опис одного запису `transfer` і баланси обох
// рахунків; той самий рахунок — BR-14; новий архівний рахунок — помилка поля, поточний архівний
// можна лишити лише в тій самій ролі; дохід і витрата цим сервісом не змінюються.
// `getTransactionEditData` для переказу — дані його форми з архівними рахунками за роллю.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  archiveAccount,
  createTransaction,
  createTransfer,
  getAccountBalances,
  getTransactionEditData,
  TRANSACTION_ERRORS,
  TRANSFER_MESSAGES,
  updateTransfer,
  type TransferEditData,
  type TransferUpdateInput,
} from "@/modules/finance";
import { isoDateFromParts, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";
import { toKopecks } from "@/shared/money";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

const DATE = isoDateFromParts(2026, 12, 5);

let card: { id: string };
let cash: { id: string };
let savings: { id: string };
let food: { id: string };

beforeEach(async () => {
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2026, 12, 1));
  card = await db.account.create({
    data: { name: "Картка", kind: "bank", openingBalance: 100_000, openingDate, sortOrder: 0 },
  });
  cash = await db.account.create({
    data: { name: "Готівка", kind: "cash", openingBalance: 5_000, openingDate, sortOrder: 1 },
  });
  savings = await db.account.create({
    data: { name: "Скарбничка", kind: "savings", openingDate, sortOrder: 2 },
  });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense" } });
});

afterAll(async () => {
  await db.$disconnect();
});

async function createCardToCash() {
  return createTransfer({
    amount: toKopecks(30_000),
    date: DATE,
    accountId: card.id,
    toAccountId: cash.id,
    description: "Зняття готівки",
    clientRequestId: randomUUID(),
  });
}

function changes(overrides: Partial<TransferUpdateInput> = {}): TransferUpdateInput {
  return {
    amount: toKopecks(30_000),
    date: DATE,
    accountId: card.id,
    toAccountId: cash.id,
    description: "Зняття готівки",
    ...overrides,
  };
}

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (caught: unknown) => caught,
  );
}

async function balancesOn(asOf: IsoDate = DATE) {
  const balances = await getAccountBalances({ asOf });
  return {
    card: balances.get(card.id),
    cash: balances.get(cash.id),
    savings: balances.get(savings.id),
  };
}

describe("updateTransfer (день 19, USER_FLOWS §4)", () => {
  it("змінює суму, дату й опис — баланси обох рахунків перераховуються, запис один", async () => {
    const created = await createCardToCash();
    const later = isoDateFromParts(2026, 12, 6);
    const updated = await updateTransfer(
      created.id,
      changes({ amount: toKopecks(12_550), date: later, description: "  Банкомат " }),
    );
    expect(updated).toMatchObject({
      id: created.id,
      type: "transfer",
      amount: 12_550,
      date: later,
      accountId: card.id,
      toAccountId: cash.id,
      categoryId: null,
      description: "Банкомат",
      clientRequestId: created.clientRequestId,
    });
    expect(await db.transaction.count()).toBe(1);
    // На стару дату переказу вже немає; на нову — нова сума (BR-2: сума балансів та сама).
    expect(await balancesOn(DATE)).toEqual({ card: 100_000, cash: 5_000, savings: 0 });
    expect(await balancesOn(later)).toEqual({
      card: 100_000 - 12_550,
      cash: 5_000 + 12_550,
      savings: 0,
    });
  });

  it("змінює рахунки й напрямок — баланси нових рахунків", async () => {
    const created = await createCardToCash();
    await updateTransfer(created.id, changes({ accountId: cash.id, toAccountId: savings.id }));
    expect(await balancesOn()).toEqual({ card: 100_000, cash: 5_000 - 30_000, savings: 30_000 });
  });

  it("порожній опис — null", async () => {
    const created = await createCardToCash();
    expect(
      (await updateTransfer(created.id, changes({ description: "   " }))).description,
    ).toBeNull();
  });

  it("той самий рахунок — BR-14 з помилкою поля «куди», дані не змінено", async () => {
    const created = await createCardToCash();
    const error = await errorOf(
      updateTransfer(created.id, changes({ toAccountId: card.id.toUpperCase() })),
    );
    expect(error).toBeInstanceOf(BusinessRuleError);
    expect(error).toMatchObject({
      rule: "BR-14",
      fieldErrors: { toAccountId: [TRANSFER_MESSAGES.sameAccount] },
    });
    expect(await db.transaction.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({
      toAccountId: cash.id,
    });
  });

  it("новий архівний рахунок — помилка поля (BR-15)", async () => {
    const created = await createCardToCash();
    await archiveAccount(savings.id);
    const error = await errorOf(updateTransfer(created.id, changes({ toAccountId: savings.id })));
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fieldErrors).toEqual({
      toAccountId: [TRANSACTION_ERRORS.accountArchived],
    });
  });

  it("поточний архівний рахунок можна лишити й змінити лише суму (PRODUCT Q17)", async () => {
    const created = await createCardToCash();
    await archiveAccount(cash.id);
    const updated = await updateTransfer(created.id, changes({ amount: toKopecks(1_000) }));
    expect(updated).toMatchObject({ amount: 1_000, toAccountId: cash.id });
  });

  it("поточний архівний рахунок в іншій ролі — помилка поля (PRODUCT Q17)", async () => {
    const created = await createCardToCash();
    await archiveAccount(cash.id);
    const error = await errorOf(
      updateTransfer(created.id, changes({ accountId: cash.id, toAccountId: card.id })),
    );
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fieldErrors).toEqual({
      accountId: [TRANSACTION_ERRORS.accountArchived],
    });
  });

  it("неіснуючий рахунок — помилка поля", async () => {
    const created = await createCardToCash();
    const error = await errorOf(updateTransfer(created.id, changes({ accountId: randomUUID() })));
    expect((error as ValidationError).fieldErrors).toEqual({
      accountId: [TRANSACTION_ERRORS.accountNotFound],
    });
  });

  it("сума 0 від викликача без схеми — помилка поля (BR-12)", async () => {
    const created = await createCardToCash();
    const error = await errorOf(updateTransfer(created.id, changes({ amount: toKopecks(0) })));
    expect(Object.keys((error as ValidationError).fieldErrors ?? {})).toEqual(["amount"]);
  });

  it("витрата цим сервісом не змінюється — ConflictError, дані не змінено", async () => {
    const expense = await createTransaction({
      type: "expense",
      amount: toKopecks(5_000),
      date: DATE,
      accountId: card.id,
      categoryId: food.id,
      description: null,
      clientRequestId: randomUUID(),
    });
    await expect(updateTransfer(expense.id, changes())).rejects.toBeInstanceOf(ConflictError);
    expect(await db.transaction.findUniqueOrThrow({ where: { id: expense.id } })).toMatchObject({
      type: "expense",
      toAccountId: null,
    });
  });

  it("неіснуюча чи некоректна операція — NotFoundError", async () => {
    await expect(updateTransfer(randomUUID(), changes())).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateTransfer("не-uuid", changes())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("у транзакції викликача відкат скасовує зміну", async () => {
    const created = await createCardToCash();
    await expect(
      db.$transaction(async (tx) => {
        await updateTransfer(created.id, changes({ amount: toKopecks(1) }), tx);
        throw new Error("відкат");
      }),
    ).rejects.toThrow("відкат");
    expect(await balancesOn()).toEqual({ card: 70_000, cash: 35_000, savings: 0 });
  });
});

describe("getTransactionEditData для переказу (день 19)", () => {
  it("переказ з активними рахунками — без архівних", async () => {
    const created = await createCardToCash();
    const data = (await getTransactionEditData(created.id)) as TransferEditData;
    expect(data.transaction).toEqual({
      id: created.id,
      type: "transfer",
      amount: 30_000,
      date: DATE,
      accountId: card.id,
      toAccountId: cash.id,
      description: "Зняття готівки",
    });
    expect(data.archivedFromAccount).toBeNull();
    expect(data.archivedToAccount).toBeNull();
    expect(data.options.accounts.map((account) => account.id)).toEqual([
      card.id,
      cash.id,
      savings.id,
    ]);
  });

  it("архівний рахунок — окремо в його ролі, серед варіантів його немає (Q17, BR-15)", async () => {
    const created = await createCardToCash();
    await archiveAccount(cash.id);
    const data = (await getTransactionEditData(created.id)) as TransferEditData;
    expect(data.archivedFromAccount).toBeNull();
    expect(data.archivedToAccount).toEqual({ id: cash.id, name: "Готівка", kind: "cash" });
    expect(data.options.accounts.map((account) => account.id)).not.toContain(cash.id);
  });
});
