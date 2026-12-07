// Сервіс операцій (roadmap день 15; FIN-3, BR-1, BR-12, BR-13, BR-15; TECHNICAL_PLAN §5, §10):
// дохід і витрата зберігаються й змінюють баланс; повторне надсилання з тим самим
// `clientRequestId` (зокрема паралельне) не створює дубль; архівні рахунки й категорії та
// категорії іншого типу відхиляються помилкою поля; варіанти форми — лише активні.
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveAccount,
  archiveCategory,
  createTransaction,
  getAccountBalances,
  getTransactionFormOptions,
  TRANSACTION_ERRORS,
  type TransactionCreateInput,
} from "@/modules/finance";
import * as transactionRepository from "@/modules/finance/repository/transaction-repository";
import { isoDateFromParts, toDbDate, type IsoDate } from "@/shared/dates";
import { db } from "@/shared/db";
import { toKopecks } from "@/shared/money";
import { ValidationError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

vi.mock("@/modules/finance/repository/transaction-repository", async (importOriginal) => {
  const original = await importOriginal<typeof transactionRepository>();
  return {
    ...original,
    findTransactionByClientRequestId: vi.fn(original.findTransactionByClientRequestId),
    lockCategoryForShare: vi.fn(original.lockCategoryForShare),
  };
});

const DATE = isoDateFromParts(2026, 12, 5);

let card: { id: string };
let cash: { id: string };
let food: { id: string };
let cafe: { id: string };
let home: { id: string };
let salary: { id: string };

beforeEach(async () => {
  vi.mocked(transactionRepository.findTransactionByClientRequestId).mockClear();
  vi.mocked(transactionRepository.lockCategoryForShare).mockClear();
  await resetDatabase();
  const openingDate = toDbDate(isoDateFromParts(2026, 12, 1));
  card = await db.account.create({
    data: { name: "Картка", kind: "bank", openingBalance: 100_000, openingDate, sortOrder: 0 },
  });
  cash = await db.account.create({
    data: { name: "Готівка", kind: "cash", openingDate, sortOrder: 1 },
  });
  food = await db.category.create({ data: { name: "Продукти", kind: "expense", sortOrder: 0 } });
  cafe = await db.category.create({
    data: { name: "Кафе", kind: "expense", parentId: food.id, sortOrder: 0 },
  });
  home = await db.category.create({ data: { name: "Дім", kind: "expense", sortOrder: 1 } });
  salary = await db.category.create({ data: { name: "Зарплата", kind: "income" } });
});

afterAll(async () => {
  await db.$disconnect();
});

function input(overrides: Partial<TransactionCreateInput> = {}): TransactionCreateInput {
  return {
    type: "expense",
    amount: toKopecks(35_000),
    date: DATE,
    accountId: card.id,
    categoryId: food.id,
    description: "Сільпо",
    clientRequestId: randomUUID(),
    ...overrides,
  };
}

async function fieldErrorsOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors;
}

async function balanceOf(accountId: string, asOf: IsoDate = DATE) {
  return (await getAccountBalances({ asOf })).get(accountId);
}

describe("створення доходу й витрати (FIN-3)", () => {
  it("витрата зберігається з усіма полями й зменшує баланс", async () => {
    const created = await createTransaction(input({ categoryId: cafe.id }));
    expect(created).toMatchObject({
      type: "expense",
      amount: 35_000,
      date: DATE,
      accountId: card.id,
      toAccountId: null,
      categoryId: cafe.id,
      description: "Сільпо",
    });
    const row = await db.transaction.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.date).toEqual(toDbDate(DATE));
    expect(await balanceOf(card.id)).toBe(100_000 - 35_000);
  });

  it("дохід зберігається й збільшує баланс", async () => {
    await createTransaction(
      input({
        type: "income",
        categoryId: salary.id,
        amount: toKopecks(1_234_56),
        description: null,
      }),
    );
    expect(await balanceOf(card.id)).toBe(100_000 + 1_234_56);
    expect(await db.transaction.findFirst()).toMatchObject({ type: "income", description: null });
  });

  it("опис обрізається, порожній — null (сервіс не довіряє викликачу)", async () => {
    const a = await createTransaction(input({ description: "  Кава  " }));
    const b = await createTransaction(input({ description: "   " }));
    expect(a.description).toBe("Кава");
    expect(b.description).toBeNull();
  });

  it("майбутня дата дозволена (Q11): баланс змінюється лише з її дня", async () => {
    const future = isoDateFromParts(2027, 1, 10);
    await createTransaction(input({ date: future }));
    expect(await balanceOf(card.id, DATE)).toBe(100_000);
    expect(await balanceOf(card.id, future)).toBe(65_000);
  });

  it("витрата, що робить баланс від'ємним, дозволена (USER_FLOWS §2)", async () => {
    await createTransaction(input({ amount: toKopecks(150_000) }));
    expect(await balanceOf(card.id)).toBe(-50_000);
  });

  it("некоректна сума чи дата від викликача без схеми — помилка поля, запису немає", async () => {
    expect(await fieldErrorsOf(createTransaction(input({ amount: 0 as never })))).toHaveProperty(
      "amount",
    );
    expect(
      await fieldErrorsOf(createTransaction(input({ amount: 1_000_000_001 as never }))),
    ).toHaveProperty("amount");
    expect(
      await fieldErrorsOf(createTransaction(input({ date: "2026-02-30" as IsoDate }))),
    ).toHaveProperty("date");
    expect(
      await fieldErrorsOf(createTransaction(input({ description: "а".repeat(501) }))),
    ).toHaveProperty("description");
    expect(await db.transaction.count()).toBe(0);
  });

  it("переказ і некоректний ключ від викликача без схеми — помилка поля, запису немає", async () => {
    expect(
      await fieldErrorsOf(createTransaction(input({ type: "transfer" as never }))),
    ).toHaveProperty("type");
    expect(
      await fieldErrorsOf(createTransaction(input({ clientRequestId: "not-a-uuid" }))),
    ).toHaveProperty("clientRequestId");
    expect(await db.transaction.count()).toBe(0);
  });
});

describe("ідемпотентність (clientRequestId)", () => {
  it("повторне надсилання повертає той самий запис і не дублює", async () => {
    const request = input();
    const first = await createTransaction(request);
    const second = await createTransaction(request);
    expect(second).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
    expect(await balanceOf(card.id)).toBe(65_000);
  });

  it("повтор з іншими даними повертає перший запис без змін (TECHNICAL_PLAN §10)", async () => {
    const request = input();
    const first = await createTransaction(request);
    const repeat = await createTransaction({
      ...request,
      amount: toKopecks(1),
      accountId: cash.id,
    });
    expect(repeat).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
  });

  it("паралельні однакові запити створюють один запис; усі отримують його", async () => {
    const request = input();
    const results = await Promise.all(Array.from({ length: 5 }, () => createTransaction(request)));
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    expect(await db.transaction.count()).toBe(1);
  });

  it("гонка, яку не помітила попередня перевірка, — повертається запис переможця", async () => {
    const request = input();
    const stored = await createTransaction(request);
    // Перевірка всередині транзакції «не бачить» запису — вставка впирається в унікальний індекс.
    vi.mocked(transactionRepository.findTransactionByClientRequestId).mockResolvedValueOnce(null);
    await expect(createTransaction(request)).resolves.toEqual(stored);
    expect(await db.transaction.count()).toBe(1);
  });

  it("різні ключі — різні записи (однакові дані — це дві реальні операції)", async () => {
    await createTransaction(input());
    await createTransaction(input());
    expect(await db.transaction.count()).toBe(2);
  });

  it("у транзакції викликача послідовний повтор теж повертає наявний запис", async () => {
    const request = input();
    const [first, second] = await db.$transaction(async (tx) => [
      await createTransaction(request, tx),
      await createTransaction(request, tx),
    ]);
    expect(second).toEqual(first);
    expect(await db.transaction.count()).toBe(1);
  });
});

describe("рахунок (BR-15)", () => {
  it("архівний рахунок — помилка поля, запису немає", async () => {
    await archiveAccount(cash.id);
    expect(await fieldErrorsOf(createTransaction(input({ accountId: cash.id })))).toEqual({
      accountId: [TRANSACTION_ERRORS.accountArchived],
    });
    expect(await db.transaction.count()).toBe(0);
  });

  it("неіснуючий або некоректний id рахунку — помилка поля", async () => {
    expect(await fieldErrorsOf(createTransaction(input({ accountId: randomUUID() })))).toEqual({
      accountId: [TRANSACTION_ERRORS.accountNotFound],
    });
    expect(await fieldErrorsOf(createTransaction(input({ accountId: "x" })))).toHaveProperty(
      "accountId",
    );
  });
});

describe("категорія (BR-13, BR-15)", () => {
  it("категорія іншого типу — помилка поля (і для доходу, і для витрати)", async () => {
    expect(await fieldErrorsOf(createTransaction(input({ categoryId: salary.id })))).toEqual({
      categoryId: [TRANSACTION_ERRORS.categoryKindMismatch],
    });
    expect(
      await fieldErrorsOf(createTransaction(input({ type: "income", categoryId: food.id }))),
    ).toEqual({ categoryId: [TRANSACTION_ERRORS.categoryKindMismatch] });
    expect(await db.transaction.count()).toBe(0);
  });

  it("тригер БД — остання лінія: його порушення стає помилкою поля «категорія»", async () => {
    // Сервісна перевірка «не бачить» невідповідності — спрацьовує тригер Transaction_category_kind_check.
    vi.mocked(transactionRepository.lockCategoryForShare).mockResolvedValueOnce({
      id: salary.id,
      kind: "expense",
      archivedAt: null,
      parentId: null,
    });
    expect(await fieldErrorsOf(createTransaction(input({ categoryId: salary.id })))).toEqual({
      categoryId: [TRANSACTION_ERRORS.categoryKindMismatch],
    });
    expect(await db.transaction.count()).toBe(0);
  });

  it("архівна категорія й підкатегорія архівного батька — помилка поля", async () => {
    await archiveCategory(home.id);
    expect(await fieldErrorsOf(createTransaction(input({ categoryId: home.id })))).toEqual({
      categoryId: [TRANSACTION_ERRORS.categoryArchived],
    });

    // Активна підкатегорія під архівним батьком (дані поза звичним сценарієм Q13).
    await db.category.update({ where: { id: food.id }, data: { archivedAt: new Date() } });
    expect(await fieldErrorsOf(createTransaction(input({ categoryId: cafe.id })))).toEqual({
      categoryId: [TRANSACTION_ERRORS.categoryArchived],
    });
    expect(await db.transaction.count()).toBe(0);
  });

  it("неіснуюча категорія — помилка поля", async () => {
    expect(await fieldErrorsOf(createTransaction(input({ categoryId: randomUUID() })))).toEqual({
      categoryId: [TRANSACTION_ERRORS.categoryNotFound],
    });
  });
});

describe("getTransactionFormOptions", () => {
  it("лише активні рахунки й категорії; без операцій — перший рахунок за замовчуванням", async () => {
    await archiveAccount(cash.id);
    await archiveCategory(home.id);
    const options = await getTransactionFormOptions();
    expect(options.accounts).toEqual([{ id: card.id, name: "Картка", kind: "bank" }]);
    expect(options.defaultAccountId).toBe(card.id);
    expect(options.categories.expense.map((option) => option.name)).toEqual(["Продукти", "Кафе"]);
    expect(options.categories.income.map((option) => option.name)).toEqual(["Зарплата"]);
  });

  it("нещодавно використані категорії — першими; рахунок — останній використаний", async () => {
    await createTransaction(input({ categoryId: food.id, accountId: card.id }));
    await createTransaction(input({ categoryId: home.id, accountId: cash.id }));
    const options = await getTransactionFormOptions();
    expect(options.categories.expense.map((option) => option.name)).toEqual([
      "Дім",
      "Продукти",
      "Кафе",
    ]);
    expect(options.defaultAccountId).toBe(cash.id);

    // Останній використаний рахунок заархівовано — за замовчуванням перший активний.
    await archiveAccount(cash.id);
    expect((await getTransactionFormOptions()).defaultAccountId).toBe(card.id);
  });

  it("без рахунків — порожній список і null за замовчуванням", async () => {
    await db.account.deleteMany();
    const options = await getTransactionFormOptions();
    expect(options.accounts).toEqual([]);
    expect(options.defaultAccountId).toBeNull();
  });
});
