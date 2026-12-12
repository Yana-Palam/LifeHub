// Server Actions операцій (TECHNICAL_PLAN §5): сесія перевіряється до сервісу, ввід — схемою,
// revalidatePath — лише після успіху; баланс — лише після витрати. Сервіси замінено моками.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError, ValidationError } from "@/shared/result";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  createTransaction: vi.fn(),
  createTransfer: vi.fn(),
  updateTransaction: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransactionEditData: vi.fn(),
  getTransactionFormOptions: vi.fn(),
  getAccountBalances: vi.fn(),
  listTransactionHistory: vi.fn(),
  todayInKyiv: vi.fn(),
}));

vi.mock("@/shared/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/shared/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/dates")>()),
  todayInKyiv: mocks.todayInKyiv,
}));
vi.mock("../services/transactions", () => ({
  createTransaction: mocks.createTransaction,
  createTransfer: mocks.createTransfer,
  updateTransaction: mocks.updateTransaction,
  updateTransfer: mocks.updateTransfer,
  deleteTransaction: mocks.deleteTransaction,
  getTransactionEditData: mocks.getTransactionEditData,
  getTransactionFormOptions: mocks.getTransactionFormOptions,
}));
vi.mock("../services/balances", () => ({ getAccountBalances: mocks.getAccountBalances }));
vi.mock("../services/transaction-history", () => ({
  listTransactionHistory: mocks.listTransactionHistory,
}));

import {
  createTransactionAction,
  createTransferAction,
  deleteTransactionAction,
  loadTransactionEditAction,
  loadTransactionFormAction,
  loadTransactionHistoryAction,
  updateTransactionAction,
  updateTransferAction,
} from "./transactions";

const ACCOUNT = "0192f5b4-7a3c-7cc1-8f00-000000000001";
const CATEGORY = "0192f5b4-7a3c-7cc1-8f00-000000000002";
const REQUEST = "3b241101-e2bb-4255-8caf-4136c566a962";
const ID = "0192f5b4-7a3c-7cc1-8f00-000000000009";

const VALUES = {
  type: "expense",
  amount: "350",
  date: "2026-12-07",
  accountId: ACCOUNT,
  categoryId: CATEGORY,
  description: " Кава ",
  clientRequestId: REQUEST,
};

const STORED = {
  id: ID,
  type: "expense",
  amount: 35_000,
  date: "2026-12-07",
  accountId: ACCOUNT,
  toAccountId: null,
  categoryId: CATEGORY,
  description: "Кава",
  clientRequestId: REQUEST,
};

const TO_ACCOUNT = "0192f5b4-7a3c-7cc1-8f00-000000000003";

const TRANSFER_VALUES = {
  amount: "2 000",
  date: "2026-12-07",
  accountId: ACCOUNT,
  toAccountId: TO_ACCOUNT,
  description: " Зняття готівки ",
  clientRequestId: REQUEST,
};

const STORED_TRANSFER = {
  id: ID,
  type: "transfer",
  amount: 200_000,
  date: "2026-12-07",
  accountId: ACCOUNT,
  toAccountId: TO_ACCOUNT,
  categoryId: null,
  description: "Зняття готівки",
  clientRequestId: REQUEST,
};

class RedirectSignal extends Error {}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireUser.mockResolvedValue({ id: "user" });
  mocks.todayInKyiv.mockReturnValue("2026-12-07");
  mocks.getAccountBalances.mockResolvedValue(new Map([[ACCOUNT, -5_000]]));
});

describe("сесія", () => {
  it.each([
    ["createTransactionAction", () => createTransactionAction(VALUES)],
    ["loadTransactionFormAction", () => loadTransactionFormAction()],
    ["loadTransactionHistoryAction", () => loadTransactionHistoryAction(`2026-12-07_${ID}`)],
    ["updateTransactionAction", () => updateTransactionAction(ID, VALUES)],
    ["deleteTransactionAction", () => deleteTransactionAction(ID)],
    ["loadTransactionEditAction", () => loadTransactionEditAction(ID)],
    ["createTransferAction", () => createTransferAction(TRANSFER_VALUES)],
    ["updateTransferAction", () => updateTransferAction(ID, TRANSFER_VALUES)],
  ])("%s без сесії — редірект guard'а, сервіси не викликаються", async (_name, call) => {
    mocks.requireUser.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(call()).rejects.toBeInstanceOf(RedirectSignal);
    expect(mocks.createTransaction).not.toHaveBeenCalled();
    expect(mocks.getTransactionFormOptions).not.toHaveBeenCalled();
    expect(mocks.listTransactionHistory).not.toHaveBeenCalled();
    expect(mocks.updateTransaction).not.toHaveBeenCalled();
    expect(mocks.deleteTransaction).not.toHaveBeenCalled();
    expect(mocks.getTransactionEditData).not.toHaveBeenCalled();
    expect(mocks.createTransfer).not.toHaveBeenCalled();
    expect(mocks.updateTransfer).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createTransactionAction", () => {
  it("розбирає ввід схемою; витрата — з балансом рахунку; оновлює сторінки", async () => {
    mocks.createTransaction.mockResolvedValue(STORED);
    await expect(createTransactionAction(VALUES)).resolves.toEqual({
      ok: true,
      data: { id: ID, type: "expense", amount: 35_000, accountId: ACCOUNT, accountBalance: -5_000 },
    });
    expect(mocks.createTransaction).toHaveBeenCalledWith({
      type: "expense",
      amount: 35_000,
      date: "2026-12-07",
      accountId: ACCOUNT,
      categoryId: CATEGORY,
      description: "Кава",
      clientRequestId: REQUEST,
    });
    expect(mocks.getAccountBalances).toHaveBeenCalledWith({ asOf: "2026-12-07" });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/finance",
      "/finance/accounts",
      "/",
    ]);
  });

  it("витрата з майбутньою датою — баланс на дату операції", async () => {
    mocks.createTransaction.mockResolvedValue({ ...STORED, date: "2027-01-10" });
    await createTransactionAction({ ...VALUES, date: "2027-01-10" });
    expect(mocks.getAccountBalances).toHaveBeenCalledWith({ asOf: "2027-01-10" });
  });

  it("дохід — без запиту балансу", async () => {
    mocks.createTransaction.mockResolvedValue({ ...STORED, type: "income" });
    const result = await createTransactionAction({ ...VALUES, type: "income" });
    expect(result).toMatchObject({ ok: true, data: { type: "income", accountBalance: null } });
    expect(mocks.getAccountBalances).not.toHaveBeenCalled();
  });

  it("некоректний ввід — помилки полів, сервіс і revalidatePath не викликаються", async () => {
    const result = await createTransactionAction({ ...VALUES, amount: "0", categoryId: "" });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "validation",
        fieldErrors: {
          amount: ["Сума має бути більшою за 0"],
          categoryId: ["Оберіть категорію"],
        },
      },
    });
    expect(mocks.createTransaction).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("доменна помилка сервісу — невдалий результат без revalidatePath", async () => {
    mocks.createTransaction.mockRejectedValue(
      new ValidationError({ accountId: ["Рахунок в архіві — оберіть інший"] }),
    );
    await expect(createTransactionAction(VALUES)).resolves.toMatchObject({
      ok: false,
      error: { fieldErrors: { accountId: ["Рахунок в архіві — оберіть інший"] } },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ключ уже належить переказу — конфлікт, а не дані переказу", async () => {
    mocks.createTransaction.mockResolvedValue({ ...STORED, type: "transfer", categoryId: null });
    await expect(createTransactionAction(VALUES)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("недоменна помилка (збій БД) прокидається далі", async () => {
    mocks.createTransaction.mockRejectedValue(new Error("connection refused"));
    await expect(createTransactionAction(VALUES)).rejects.toThrow("connection refused");
  });
});

describe("loadTransactionFormAction", () => {
  it("повертає варіанти сервісу", async () => {
    const options = {
      accounts: [],
      categories: { expense: [], income: [] },
      defaultAccountId: null,
    };
    mocks.getTransactionFormOptions.mockResolvedValue(options);
    await expect(loadTransactionFormAction()).resolves.toEqual({ ok: true, data: options });
  });
});

describe("loadTransactionHistoryAction", () => {
  it("розбирає курсор і повертає сторінку сервісу", async () => {
    const page = { items: [], dayTotals: {}, nextCursor: null, summary: null };
    mocks.listTransactionHistory.mockResolvedValue(page);
    await expect(loadTransactionHistoryAction(`2026-12-07_${ID}`)).resolves.toEqual({
      ok: true,
      data: page,
    });
    expect(mocks.listTransactionHistory).toHaveBeenCalledWith({
      cursor: { date: "2026-12-07", id: ID },
      filters: {},
    });
  });

  it("передає сервісу розібрані фільтри (день 20)", async () => {
    mocks.listTransactionHistory.mockResolvedValue({
      items: [],
      dayTotals: {},
      nextCursor: null,
      summary: null,
    });
    await loadTransactionHistoryAction(`2026-12-07_${ID}`, {
      from: "2026-12-01",
      to: "2026-12-31",
      accountId: ID,
      type: "expense",
      query: " Кава ",
    });
    expect(mocks.listTransactionHistory).toHaveBeenCalledWith({
      cursor: { date: "2026-12-07", id: ID },
      filters: {
        from: "2026-12-01",
        to: "2026-12-31",
        accountId: ID,
        type: "expense",
        query: "Кава",
      },
    });
  });

  it.each([
    [null],
    [{ type: "refund" }],
    [{ accountId: "1" }],
    [{ from: "2026-12-02", to: "2026-12-01" }],
    [{ hack: 1 }],
  ])("некоректні фільтри %j — помилка валідації, сервіс не викликається", async (filters) => {
    await expect(loadTransactionHistoryAction(`2026-12-07_${ID}`, filters)).resolves.toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(mocks.listTransactionHistory).not.toHaveBeenCalled();
  });

  it.each([[undefined], [""], ["2026-12-07"], [`2026-12-07_${ID}' OR 1=1`], [{ date: "x" }]])(
    "некоректний курсор %j — помилка валідації, сервіс не викликається",
    async (cursor) => {
      await expect(loadTransactionHistoryAction(cursor)).resolves.toMatchObject({
        ok: false,
        error: { code: "validation" },
      });
      expect(mocks.listTransactionHistory).not.toHaveBeenCalled();
    },
  );
});

const PATHS = ["/finance", "/finance/accounts", "/"];

function revalidated() {
  return mocks.revalidatePath.mock.calls.map(([path]) => path);
}

describe("updateTransactionAction (день 17)", () => {
  it("тип і ключ із вводу не передаються сервісу; витрата — з балансом; оновлює сторінки", async () => {
    mocks.updateTransaction.mockResolvedValue(STORED);
    await expect(
      updateTransactionAction(ID, { ...VALUES, type: "income", clientRequestId: "x" }),
    ).resolves.toEqual({
      ok: true,
      data: { id: ID, type: "expense", amount: 35_000, accountId: ACCOUNT, accountBalance: -5_000 },
    });
    expect(mocks.updateTransaction).toHaveBeenCalledWith(ID, {
      amount: 35_000,
      date: "2026-12-07",
      accountId: ACCOUNT,
      categoryId: CATEGORY,
      description: "Кава",
    });
    expect(revalidated()).toEqual(PATHS);
  });

  it("дохід — без запиту балансу", async () => {
    mocks.updateTransaction.mockResolvedValue({ ...STORED, type: "income" });
    await expect(updateTransactionAction(ID, VALUES)).resolves.toMatchObject({
      ok: true,
      data: { accountBalance: null },
    });
    expect(mocks.getAccountBalances).not.toHaveBeenCalled();
  });

  it.each([[undefined], [""], ["not-a-uuid"], [42]])(
    "некоректний id %j — помилка, сервіс не викликається",
    async (id) => {
      await expect(updateTransactionAction(id, VALUES)).resolves.toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
      expect(mocks.updateTransaction).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("некоректні поля — помилки полів, сервіс не викликається", async () => {
    const result = await updateTransactionAction(ID, { ...VALUES, amount: "-5" });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    expect(mocks.updateTransaction).not.toHaveBeenCalled();
  });

  it("операції вже немає — not_found і оновлення сторінок (рядок зникне)", async () => {
    mocks.updateTransaction.mockRejectedValue(new NotFoundError("Операцію не знайдено"));
    await expect(updateTransactionAction(ID, VALUES)).resolves.toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(revalidated()).toEqual(PATHS);
  });

  it("помилка поля від сервісу — без оновлення сторінок", async () => {
    mocks.updateTransaction.mockRejectedValue(
      new ValidationError({ categoryId: ["Категорія в архіві — оберіть іншу"] }),
    );
    await expect(updateTransactionAction(ID, VALUES)).resolves.toMatchObject({
      ok: false,
      error: { fieldErrors: { categoryId: ["Категорія в архіві — оберіть іншу"] } },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteTransactionAction (день 17)", () => {
  it("видаляє й повертає тип і суму для повідомлення; оновлює сторінки", async () => {
    mocks.deleteTransaction.mockResolvedValue(STORED);
    await expect(deleteTransactionAction(ID)).resolves.toEqual({
      ok: true,
      data: { id: ID, type: "expense", amount: 35_000 },
    });
    expect(mocks.deleteTransaction).toHaveBeenCalledWith(ID);
    expect(revalidated()).toEqual(PATHS);
  });

  it("некоректний id — помилка, сервіс не викликається", async () => {
    await expect(deleteTransactionAction("1; DROP TABLE")).resolves.toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(mocks.deleteTransaction).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("повторне видалення — not_found, сторінки оновлюються", async () => {
    mocks.deleteTransaction.mockRejectedValue(new NotFoundError("Операцію не знайдено"));
    await expect(deleteTransactionAction(ID)).resolves.toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(revalidated()).toEqual(PATHS);
  });
});

describe("loadTransactionEditAction (день 17)", () => {
  it("повертає дані сервісу", async () => {
    const data = { transaction: { id: ID }, options: {}, archivedAccount: null };
    mocks.getTransactionEditData.mockResolvedValue(data);
    await expect(loadTransactionEditAction(ID)).resolves.toEqual({ ok: true, data });
    expect(mocks.getTransactionEditData).toHaveBeenCalledWith(ID);
  });

  it("конфлікт сервісу стає невдалим результатом", async () => {
    mocks.getTransactionEditData.mockRejectedValue(
      new ConflictError("Це переказ — змініть його формою переказу"),
    );
    await expect(loadTransactionEditAction(ID)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });
});

describe("createTransferAction (день 19)", () => {
  it("розбирає ввід схемою; повертає баланс рахунку «звідки»; оновлює сторінки", async () => {
    mocks.createTransfer.mockResolvedValue(STORED_TRANSFER);
    await expect(createTransferAction(TRANSFER_VALUES)).resolves.toEqual({
      ok: true,
      data: {
        id: ID,
        type: "transfer",
        amount: 200_000,
        accountId: ACCOUNT,
        toAccountId: TO_ACCOUNT,
        accountBalance: -5_000,
      },
    });
    expect(mocks.createTransfer).toHaveBeenCalledWith({
      amount: 200_000,
      date: "2026-12-07",
      accountId: ACCOUNT,
      toAccountId: TO_ACCOUNT,
      description: "Зняття готівки",
      clientRequestId: REQUEST,
    });
    expect(mocks.getAccountBalances).toHaveBeenCalledWith({ asOf: "2026-12-07" });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3);
  });

  it("той самий рахунок — помилка поля «куди» схемою, сервіс не викликається (BR-14)", async () => {
    const result = await createTransferAction({ ...TRANSFER_VALUES, toAccountId: ACCOUNT });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "validation", fieldErrors: { toAccountId: [expect.any(String)] } },
    });
    expect(mocks.createTransfer).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ключ уже належить витраті — конфлікт, а не дані витрати", async () => {
    mocks.createTransfer.mockResolvedValue(STORED);
    await expect(createTransferAction(TRANSFER_VALUES)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("updateTransferAction (день 19)", () => {
  it("ключ, тип і категорія з вводу не передаються сервісу; оновлює сторінки", async () => {
    mocks.updateTransfer.mockResolvedValue(STORED_TRANSFER);
    const result = await updateTransferAction(ID, {
      ...TRANSFER_VALUES,
      type: "expense",
      categoryId: CATEGORY,
    });
    expect(result).toMatchObject({ ok: true, data: { type: "transfer", toAccountId: TO_ACCOUNT } });
    expect(mocks.updateTransfer).toHaveBeenCalledWith(ID, {
      amount: 200_000,
      date: "2026-12-07",
      accountId: ACCOUNT,
      toAccountId: TO_ACCOUNT,
      description: "Зняття готівки",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3);
  });

  it("некоректний id — not_found без оновлення сторінок", async () => {
    await expect(updateTransferAction("x", TRANSFER_VALUES)).resolves.toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(mocks.updateTransfer).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("переказу вже немає — not_found і оновлення сторінок", async () => {
    mocks.updateTransfer.mockRejectedValue(new NotFoundError("Операцію не знайдено"));
    await expect(updateTransferAction(ID, TRANSFER_VALUES)).resolves.toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3);
  });
});
