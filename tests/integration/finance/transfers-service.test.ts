// Переказ між власними рахунками (roadmap день 18; FIN-4, USER_FLOWS §3; BR-1, BR-2, BR-12, BR-13,
// BR-14, BR-15): один запис `transfer` без категорії змінює баланси двох рахунків на ту саму суму
// й не потрапляє в доходи й витрати; той самий рахунок — BR-14; архівні й неіснуючі рахунки —
// помилка поля; повтор з тим самим `clientRequestId` не дублює; усе — в одній транзакції БД.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveAccount,
  createTransaction,
  createTransfer,
  deleteTransaction,
  getAccountBalances,
  listTransactionHistory,
  TRANSACTION_ERRORS,
  TRANSFER_MESSAGES,
  type TransferCreateInput,
} from "@/modules/finance";
import * as transactionDomain from "@/modules/finance/domain/transaction";
import { sumAccountMovements } from "@/modules/finance/repository/balance-repository";
import * as transactionRepository from "@/modules/finance/repository/transaction-repository";
import { isoDateFromParts, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";
import { toKopecks } from "@/shared/money";
import { BusinessRuleError, ValidationError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

vi.mock("@/modules/finance/repository/transaction-repository", async (importOriginal) => {
  const original = await importOriginal<typeof transactionRepository>();
  return {
    ...original,
    findTransactionByClientRequestId: vi.fn(original.findTransactionByClientRequestId),
    insertTransaction: vi.fn(original.insertTransaction),
  };
});

vi.mock("@/modules/finance/domain/transaction", async (importOriginal) => {
  const original = await importOriginal<typeof transactionDomain>();
  return { ...original, isSameAccountTransfer: vi.fn(original.isSameAccountTransfer) };
});

const DATE = isoDateFromParts(2026, 12, 5);

let card: { id: string };
let cash: { id: string };
let savings: { id: string };
let food: { id: string };
let salary: { id: string };

beforeEach(async () => {
  vi.mocked(transactionRepository.findTransactionByClientRequestId).mockClear();
  vi.mocked(transactionRepository.insertTransaction).mockClear();
  vi.mocked(transactionDomain.isSameAccountTransfer).mockClear();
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
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

function transfer(overrides: Partial<TransferCreateInput> = {}): TransferCreateInput {
  return {
    amount: toKopecks(30_000),
    date: DATE,
    accountId: card.id,
    toAccountId: cash.id,
    description: "Зняття готівки",
    clientRequestId: randomUUID(),
    ...overrides,
  };
}

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (caught: unknown) => caught,
  );
}

async function fieldErrorsOf(promise: Promise<unknown>) {
  const error = await errorOf(promise);
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors;
}

async function expectSameAccountError(promise: Promise<unknown>) {
  const error = await errorOf(promise);
  expect(error).toBeInstanceOf(BusinessRuleError);
  expect(error).toMatchObject({
    rule: "BR-14",
    fieldErrors: { toAccountId: [TRANSFER_MESSAGES.sameAccount] },
  });
}

async function balancesOn(asOf: IsoDate = DATE) {
  const balances = await getAccountBalances({ asOf });
  return {
    card: balances.get(card.id),
    cash: balances.get(cash.id),
    savings: balances.get(savings.id),
  };
}

describe("створення переказу (FIN-4, USER_FLOWS §3)", () => {
  it("один запис transfer без категорії з усіма полями", async () => {
    const request = transfer({ description: "  Зняття готівки  " });
    const created = await createTransfer(request);
    expect(created).toEqual({
      id: expect.any(String),
      type: "transfer",
      amount: 30_000,
      date: DATE,
      accountId: card.id,
      toAccountId: cash.id,
      categoryId: null,
      description: "Зняття готівки",
      clientRequestId: request.clientRequestId,
    });
    expect(await db.transaction.count()).toBe(1);
  });

  it("баланс «звідки» зменшено, «куди» збільшено на ту саму суму; сума балансів не змінилась (BR-2)", async () => {
    const before = await balancesOn();
    await createTransfer(transfer());
    const after = await balancesOn();
    expect(after).toEqual({ card: 70_000, cash: 35_000, savings: 0 });
    expect(after.card! + after.cash! + after.savings!).toBe(
      before.card! + before.cash! + before.savings!,
    );
  });

  it("не впливає на доходи й витрати: агрегати балансу (BR-2)", async () => {
    await createTransaction({
      type: "income",
      amount: toKopecks(20_000),
      date: DATE,
      accountId: card.id,
      categoryId: salary.id,
      description: null,
      clientRequestId: randomUUID(),
    });
    await createTransaction({
      type: "expense",
      amount: toKopecks(4_000),
      date: DATE,
      accountId: cash.id,
      categoryId: food.id,
      description: null,
      clientRequestId: randomUUID(),
    });
    const before = await sumAccountMovements(DATE, db);

    await createTransfer(transfer({ accountId: card.id, toAccountId: cash.id }));
    await createTransfer(
      transfer({ accountId: cash.id, toAccountId: savings.id, amount: toKopecks(1_000) }),
    );

    const after = await sumAccountMovements(DATE, db);
    for (const account of [card, cash]) {
      expect(after.get(account.id)?.income).toBe(before.get(account.id)?.income);
      expect(after.get(account.id)?.expense).toBe(before.get(account.id)?.expense);
    }
    expect(after.get(card.id)).toMatchObject({ income: 20_000, expense: 0, transferOut: 30_000 });
    expect(after.get(cash.id)).toMatchObject({
      income: 0,
      expense: 4_000,
      transferIn: 30_000,
      transferOut: 1_000,
    });
    expect(after.get(savings.id)).toMatchObject({ income: 0, expense: 0, transferIn: 1_000 });
  });

  it("не впливає на підсумок дня в історії; у списку — з рахунком «куди» (BR-2)", async () => {
    await createTransaction({
      type: "expense",
      amount: toKopecks(4_000),
      date: DATE,
      accountId: card.id,
      categoryId: food.id,
      description: null,
      clientRequestId: randomUUID(),
    });
    const before = await listTransactionHistory();
    const created = await createTransfer(transfer());
    const after = await listTransactionHistory();
    expect(after.dayTotals[DATE]).toBe(before.dayTotals[DATE]);
    expect(after.dayTotals[DATE]).toBe(-4_000);
    expect(after.items.find((item) => item.id === created.id)).toMatchObject({
      type: "transfer",
      amount: 30_000,
      account: { id: card.id, name: "Картка" },
      toAccount: { id: cash.id, name: "Готівка" },
      category: null,
    });
  });

  it("майбутня дата (Q11): баланси змінюються лише з її дня", async () => {
    const future = isoDateFromParts(2026, 12, 20);
    await createTransfer(transfer({ date: future }));
    expect(await balancesOn(isoDateFromParts(2026, 12, 19))).toMatchObject({
      card: 100_000,
      cash: 5_000,
    });
    expect(await balancesOn(future)).toMatchObject({ card: 70_000, cash: 35_000 });
  });

  it("баланс «звідки» може стати від'ємним (PRODUCT Q9)", async () => {
    await createTransfer(
      transfer({ accountId: cash.id, toAccountId: card.id, amount: toKopecks(8_000) }),
    );
    expect(await balancesOn()).toMatchObject({ cash: -3_000, card: 108_000 });
  });

  it("видалення переказу повертає обидва баланси", async () => {
    const created = await createTransfer(transfer());
    await deleteTransaction(created.id);
    expect(await balancesOn()).toEqual({ card: 100_000, cash: 5_000, savings: 0 });
  });
});

describe("той самий рахунок (BR-14)", () => {
  it("різні рахунки з uuid у верхньому регістрі — переказ створюється з тими самими id", async () => {
    const created = await createTransfer(
      transfer({ accountId: card.id.toUpperCase(), toAccountId: cash.id.toUpperCase() }),
    );
    expect(created).toMatchObject({ accountId: card.id, toAccountId: cash.id });
    expect(await balancesOn()).toMatchObject({ card: 70_000, cash: 35_000 });
  });

  it("BusinessRuleError з помилкою поля «куди», запису немає", async () => {
    await expectSameAccountError(createTransfer(transfer({ toAccountId: card.id })));
    expect(await db.transaction.count()).toBe(0);
  });

  it("той самий uuid у верхньому регістрі — теж BR-14", async () => {
    await expectSameAccountError(createTransfer(transfer({ toAccountId: card.id.toUpperCase() })));
    expect(await db.transaction.count()).toBe(0);
  });

  it("остання лінія — Transaction_type_check: порушення теж стає BR-14", async () => {
    // Обхід перевірки сервісу (усі виклики): запит має дійти до вставки й упертися в CHECK.
    const sameAccount = vi.mocked(transactionDomain.isSameAccountTransfer);
    const original = sameAccount.getMockImplementation();
    sameAccount.mockReturnValue(false);
    try {
      await expectSameAccountError(createTransfer(transfer({ toAccountId: card.id })));
    } finally {
      if (original) sameAccount.mockImplementation(original);
    }
    expect(transactionRepository.insertTransaction).toHaveBeenCalledTimes(1);
    expect(await db.transaction.count()).toBe(0);
  });
});

describe("рахунки переказу (BR-15)", () => {
  it.each(["accountId", "toAccountId"] as const)(
    "архівний рахунок у полі %s — помилка цього поля, запису немає",
    async (field) => {
      await archiveAccount(savings.id);
      const request =
        field === "accountId"
          ? transfer({ accountId: savings.id })
          : transfer({ toAccountId: savings.id });
      expect(await fieldErrorsOf(createTransfer(request))).toEqual({
        [field]: [TRANSACTION_ERRORS.accountArchived],
      });
      expect(await db.transaction.count()).toBe(0);
    },
  );

  it("обидва рахунки недоступні — помилки обох полів одразу", async () => {
    await archiveAccount(savings.id);
    expect(
      await fieldErrorsOf(
        createTransfer(transfer({ accountId: randomUUID(), toAccountId: savings.id })),
      ),
    ).toEqual({
      accountId: [TRANSACTION_ERRORS.accountNotFound],
      toAccountId: [TRANSACTION_ERRORS.accountArchived],
    });
  });

  it("неіснуючий рахунок «куди» — помилка поля", async () => {
    expect(await fieldErrorsOf(createTransfer(transfer({ toAccountId: randomUUID() })))).toEqual({
      toAccountId: [TRANSACTION_ERRORS.accountNotFound],
    });
  });
});

describe("ввід від викликача без схеми (BR-12)", () => {
  it("сума 0, від'ємна, дробова, понад ліміт — помилка поля, запису немає", async () => {
    for (const amount of [0, -100, 1.5, 1_000_000_001]) {
      expect(
        await fieldErrorsOf(createTransfer(transfer({ amount: amount as never }))),
      ).toHaveProperty("amount");
    }
    expect(await db.transaction.count()).toBe(0);
  });

  it("некоректні дата, id рахунків і ключ — помилки полів", async () => {
    const errors = await fieldErrorsOf(
      createTransfer(
        transfer({
          date: "2026-02-30" as IsoDate,
          accountId: "x",
          toAccountId: "",
          clientRequestId: "not-a-uuid",
        }),
      ),
    );
    expect(Object.keys(errors).sort()).toEqual([
      "accountId",
      "clientRequestId",
      "date",
      "toAccountId",
    ]);
  });

  it("опис понад 500 символів — помилка; пробіли — null", async () => {
    expect(
      await fieldErrorsOf(createTransfer(transfer({ description: "я".repeat(501) }))),
    ).toHaveProperty("description");
    const created = await createTransfer(transfer({ description: "   " }));
    expect(created.description).toBeNull();
  });
});

describe("ідемпотентність (clientRequestId)", () => {
  it("повтор після архівування рахунку повертає наявний запис без помилки", async () => {
    const request = transfer();
    const first = await createTransfer(request);
    await archiveAccount(cash.id);
    await expect(createTransfer(request)).resolves.toEqual(first);
    expect(await db.transaction.count()).toBe(1);
  });

  it("повторне надсилання повертає той самий запис і не змінює баланси вдруге", async () => {
    const request = transfer();
    const first = await createTransfer(request);
    const second = await createTransfer(request);
    expect(second).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
    expect(await balancesOn()).toMatchObject({ card: 70_000, cash: 35_000 });
  });

  it("паралельні однакові запити створюють один запис", async () => {
    const request = transfer();
    const results = await Promise.all(Array.from({ length: 5 }, () => createTransfer(request)));
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    expect(await db.transaction.count()).toBe(1);
  });

  it("гонка, яку не помітила попередня перевірка, — повертається запис переможця", async () => {
    const request = transfer();
    const stored = await createTransfer(request);
    vi.mocked(transactionRepository.findTransactionByClientRequestId).mockResolvedValueOnce(null);
    await expect(createTransfer(request)).resolves.toEqual(stored);
    expect(await db.transaction.count()).toBe(1);
  });

  it("у транзакції викликача послідовний повтор повертає наявний запис", async () => {
    const request = transfer();
    const [first, second] = await db.$transaction(async (tx) => [
      await createTransfer(request, tx),
      await createTransfer(request, tx),
    ]);
    expect(second).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
  });
});

describe("транзакція БД викликача", () => {
  it("архівування рахунку «куди» чекає кінця переказу (FOR SHARE, BR-15)", async () => {
    let archived = false;
    let archive: Promise<void> | undefined;
    await db.$transaction(async (tx) => {
      await createTransfer(transfer({ toAccountId: savings.id }), tx);
      archive = archiveAccount(savings.id).then(() => {
        archived = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(archived).toBe(false);
    });
    await archive;
    expect(archived).toBe(true);
    expect(await db.transaction.count()).toBe(1);
    expect(await db.account.findUniqueOrThrow({ where: { id: savings.id } })).toMatchObject({
      archivedAt: expect.any(Date),
    });
  });

  it("відкат скасовує переказ: баланси без змін", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await createTransfer(transfer(), tx);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await db.transaction.count()).toBe(0);
    expect(await balancesOn()).toEqual({ card: 100_000, cash: 5_000, savings: 0 });
  });

  it("паралельні перекази між тими самими рахунками в обидва боки проходять", async () => {
    await Promise.all([
      createTransfer(transfer({ accountId: card.id, toAccountId: cash.id })),
      createTransfer(
        transfer({ accountId: cash.id, toAccountId: card.id, amount: toKopecks(1_000) }),
      ),
      createTransfer(
        transfer({ accountId: card.id, toAccountId: cash.id, amount: toKopecks(500) }),
      ),
    ]);
    expect(await db.transaction.count()).toBe(3);
    expect(await balancesOn()).toMatchObject({
      card: 70_000 - 500 + 1_000,
      cash: 5_000 + 30_000 + 500 - 1_000,
    });
  });
});
