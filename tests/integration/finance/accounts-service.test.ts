// Сервіс рахунків (roadmap, день 9; FIN-1, FIN-2, BR-15, AC-F6) на гілці Neon `test`.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ACCOUNT_ERRORS,
  accountInputSchema,
  archiveAccount,
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  restoreAccount,
  updateAccount,
  type AccountFormValues,
} from "@/modules/finance";
import { Prisma } from "@/generated/prisma/client";
import * as accountRepository from "@/modules/finance/repository/account-repository";
import { todayInKyiv } from "@/shared/dates";
import { db } from "@/shared/db";
import { ConflictError, NotFoundError, toActionResult, ValidationError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

// Модуль репозиторію замінюється обгорткою з тими самими функціями, щоб окремі тести могли
// підмінити accountHasTransactions і deleteAccountRow (перевірити реакцію сервісу на окремий шар захисту).
vi.mock("@/modules/finance/repository/account-repository", async (importOriginal) => {
  const original = await importOriginal<typeof accountRepository>();
  return {
    ...original,
    accountHasTransactions: vi.fn(original.accountHasTransactions),
    deleteAccountRow: vi.fn(original.deleteAccountRow),
  };
});

const MISSING_ID = "0192f5b4-7a3c-7cc1-8f00-000000000000";

function input(values: Partial<AccountFormValues> = {}) {
  return accountInputSchema.parse({
    name: "Картка",
    kind: "bank",
    openingBalance: "0",
    openingDate: "2026-12-01",
    ...values,
  });
}

async function expectError<T extends Error>(
  promise: Promise<unknown>,
  type: new (...args: never[]) => T,
): Promise<T> {
  const error = await promise.then(
    () => {
      throw new Error("Очікувалась помилка");
    },
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(type);
  return error as T;
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.mocked(accountRepository.accountHasTransactions).mockClear();
  vi.mocked(accountRepository.deleteAccountRow).mockClear();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("createAccount", () => {
  it("створює рахунок із початковим балансом у копійках і датою (FIN-1, FIN-2)", async () => {
    const account = await createAccount(
      input({ name: "  Готівка  ", kind: "cash", openingBalance: "1 234,56" }),
    );
    expect(account).toMatchObject({
      name: "Готівка",
      kind: "cash",
      openingBalance: 123456,
      openingDate: "2026-12-01",
      sortOrder: 0,
      archivedAt: null,
    });
    expect(await getAccount(account.id)).toEqual(account);
  });

  it("усі три типи рахунку", async () => {
    for (const kind of ["cash", "bank", "savings"] as const) {
      await createAccount(input({ name: `Рахунок ${kind}`, kind }));
    }
    // Порядок однакових sortOrder у межах мілісекунди не гарантований — порівнюємо як множину.
    expect((await listAccounts()).map((account) => account.kind).sort()).toEqual([
      "bank",
      "cash",
      "savings",
    ]);
  });

  it("без дати — сьогодні за Києвом", async () => {
    const before = todayInKyiv();
    const account = await createAccount(input({ openingDate: "" }));
    // Прогін може перетнути північ за Києвом.
    expect([before, todayInKyiv()]).toContain(account.openingDate);
  });

  it("сервіс сам обрізає назву і перевіряє її (виклик без схеми форми)", async () => {
    const base = input();
    expect((await createAccount({ ...base, name: " Готівка\t" })).name).toBe("Готівка");
    const error = await expectError(createAccount({ ...base, name: "  " }), ValidationError);
    expect(error.fieldErrors).toEqual({ name: ["Введіть назву рахунку"] });
  });

  it.each([
    ["-10 000 000", -1_000_000_000],
    ["10 000 000", 1_000_000_000],
    ["0", 0],
    ["-0,01", -1],
  ])("крайовий початковий баланс %j зберігається як %i коп.", async (openingBalance, kopecks) => {
    const account = await createAccount(input({ openingBalance }));
    expect(account.openingBalance).toBe(kopecks);
    expect((await getAccount(account.id)).openingBalance).toBe(kopecks);
  });

  it("дубль назви серед активних без урахування регістру — конфлікт поля «назва»", async () => {
    await createAccount(input({ name: "Картка Ґ" }));
    const error = await expectError(createAccount(input({ name: "КАРТКА ґ" })), ConflictError);
    expect(error.message).toBe(ACCOUNT_ERRORS.duplicateName);
    expect(toActionResult(error)).toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: ACCOUNT_ERRORS.duplicateName,
        fieldErrors: { name: [ACCOUNT_ERRORS.duplicateName] },
      },
    });
    expect(await listAccounts()).toHaveLength(1);
  });

  it("апостроф у назві зберігається як ʼ; назва з іншим знаком апострофа — дубль (PRODUCT Q15)", async () => {
    const account = await createAccount(input({ name: "Об'єднаний" }));
    expect(account.name).toBe("Обʼєднаний");
    expect((await getAccount(account.id)).name).toBe("Обʼєднаний");
    await expectError(createAccount(input({ name: "Об’єднаний" })), ConflictError);
    const other = await createAccount(input({ name: "Картка" }));
    await expectError(updateAccount(other.id, input({ name: "Обʼєднаний" })), ConflictError);
    const renamed = await updateAccount(other.id, input({ name: "Картка дружини'" }));
    expect(renamed.name).toBe("Картка дружиниʼ");
  });

  it("назва архівного рахунку не заважає створити новий", async () => {
    const old = await createAccount(input({ name: "Готівка" }));
    await archiveAccount(old.id);
    const fresh = await createAccount(input({ name: "Готівка" }));
    expect(fresh.id).not.toBe(old.id);
  });

  it("працює в транзакції сервісу-викликача (tx) і відкочується разом з нею", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await createAccount(input({ name: "Тимчасовий" }), tx);
        expect(await listAccounts({}, tx)).toHaveLength(1);
        throw new Error("відкат");
      }),
    ).rejects.toThrow("відкат");
    expect(await listAccounts()).toHaveLength(0);
  });
});

describe("updateAccount", () => {
  it("змінює назву, тип, початковий баланс і дату", async () => {
    const account = await createAccount(input());
    const updated = await updateAccount(
      account.id,
      input({
        name: "Скарбничка",
        kind: "savings",
        openingBalance: "-500",
        openingDate: "2026-01-31",
      }),
    );
    expect(updated).toEqual({
      ...account,
      name: "Скарбничка",
      kind: "savings",
      openingBalance: -50000,
      openingDate: "2026-01-31",
    });
  });

  it("зберегти ту саму назву (зі зміною регістру) — не конфлікт", async () => {
    const account = await createAccount(input({ name: "картка" }));
    expect((await updateAccount(account.id, input({ name: "Картка" }))).name).toBe("Картка");
  });

  it("назва іншого активного рахунку — конфлікт; дані не змінено", async () => {
    await createAccount(input({ name: "Готівка" }));
    const card = await createAccount(input({ name: "Картка" }));
    await expectError(updateAccount(card.id, input({ name: "ГОТІВКА" })), ConflictError);
    expect((await getAccount(card.id)).name).toBe("Картка");
  });

  it("архівний рахунок можна змінити", async () => {
    const account = await createAccount(input());
    const archived = await archiveAccount(account.id);
    const updated = await updateAccount(account.id, input({ name: "Стара картка" }));
    expect(updated).toMatchObject({ name: "Стара картка", archivedAt: archived.archivedAt });
  });

  it.each([MISSING_ID, "не-uuid"])("неіснуючий рахунок %j — NotFoundError", async (id) => {
    const error = await expectError(updateAccount(id, input()), NotFoundError);
    expect(error.message).toBe(ACCOUNT_ERRORS.notFound);
  });
});

describe("archiveAccount і listAccounts", () => {
  it("архівний рахунок зникає зі списку, але лишається з includeArchived (BR-15)", async () => {
    const cash = await createAccount(input({ name: "Готівка" }));
    const card = await createAccount(input({ name: "Картка" }));
    const archived = await archiveAccount(cash.id);
    expect(archived.archivedAt).toBeInstanceOf(Date);

    expect((await listAccounts()).map((account) => account.id)).toEqual([card.id]);
    expect(
      (await listAccounts({ includeArchived: true })).map((account) => account.id).sort(),
    ).toEqual([cash.id, card.id].sort());
    expect((await getAccount(cash.id)).archivedAt).toEqual(archived.archivedAt);
  });

  it("архівування в транзакції викликача відкочується разом з нею", async () => {
    const account = await createAccount(input());
    await expect(
      db.$transaction(async (tx) => {
        expect((await archiveAccount(account.id, tx)).archivedAt).toBeInstanceOf(Date);
        throw new Error("відкат");
      }),
    ).rejects.toThrow("відкат");
    expect((await getAccount(account.id)).archivedAt).toBeNull();
  });

  it("повторне архівування нічого не змінює", async () => {
    const account = await createAccount(input());
    const first = await archiveAccount(account.id);
    const second = await archiveAccount(account.id);
    expect(second.archivedAt).toEqual(first.archivedAt);
  });

  it.each([MISSING_ID, "123"])("неіснуючий рахунок %j — NotFoundError", async (id) => {
    await expectError(archiveAccount(id), NotFoundError);
    await expectError(getAccount(id), NotFoundError);
  });
});

describe("restoreAccount (PRODUCT Q12, день 10)", () => {
  it("повертає архівний рахунок у список активних, решта полів без змін", async () => {
    const account = await createAccount(input({ openingBalance: "-1 500" }));
    await archiveAccount(account.id);
    const restored = await restoreAccount(account.id);
    expect(restored).toEqual(account);
    expect((await listAccounts()).map((item) => item.id)).toEqual([account.id]);
  });

  it("відновлення активного рахунку нічого не змінює", async () => {
    const account = await createAccount(input());
    expect(await restoreAccount(account.id)).toEqual(account);
  });

  it("назва зайнята активним рахунком — ConflictError, рахунок лишається в архіві", async () => {
    const old = await createAccount(input({ name: "Готівка" }));
    const archived = await archiveAccount(old.id);
    await createAccount(input({ name: "готівка" }));

    const error = await expectError(restoreAccount(old.id), ConflictError);
    expect(error.message).toBe(ACCOUNT_ERRORS.restoreDuplicateName);
    expect(toActionResult(error)).toEqual({
      ok: false,
      error: { code: "conflict", message: ACCOUNT_ERRORS.restoreDuplicateName },
    });
    expect((await getAccount(old.id)).archivedAt).toEqual(archived.archivedAt);
  });

  it("після перейменування архівного рахунку відновлення вдається", async () => {
    const old = await createAccount(input({ name: "Готівка" }));
    await archiveAccount(old.id);
    await createAccount(input({ name: "Готівка" }));
    await updateAccount(old.id, input({ name: "Стара готівка" }));
    expect((await restoreAccount(old.id)).archivedAt).toBeNull();
  });

  it("у транзакції викликача відновлення відкочується разом з нею", async () => {
    const account = await createAccount(input());
    await archiveAccount(account.id);
    await expect(
      db.$transaction(async (tx) => {
        expect((await restoreAccount(account.id, tx)).archivedAt).toBeNull();
        throw new Error("відкат");
      }),
    ).rejects.toThrow("відкат");
    expect((await getAccount(account.id)).archivedAt).toBeInstanceOf(Date);
  });

  it.each([MISSING_ID, "xyz"])("неіснуючий рахунок %j — NotFoundError", async (id) => {
    const error = await expectError(restoreAccount(id), NotFoundError);
    expect(error.message).toBe(ACCOUNT_ERRORS.notFound);
  });
});

describe("deleteAccount (BR-15, AC-F6)", () => {
  it("рахунок без транзакцій видаляється", async () => {
    const account = await createAccount(input());
    await deleteAccount(account.id);
    expect(await listAccounts({ includeArchived: true })).toHaveLength(0);
    expect(accountRepository.accountHasTransactions).toHaveBeenCalledWith(
      account.id,
      expect.anything(),
    );
  });

  it("архівний рахунок без транзакцій теж можна видалити", async () => {
    const account = await createAccount(input());
    await archiveAccount(account.id);
    await deleteAccount(account.id);
    await expectError(getAccount(account.id), NotFoundError);
  });

  it("рахунок з транзакціями не видаляється — ConflictError BR-15 з порадою архівувати", async () => {
    const account = await createAccount(input());
    vi.mocked(accountRepository.accountHasTransactions).mockResolvedValueOnce(true);

    const error = await expectError(deleteAccount(account.id), ConflictError);
    expect(error).toMatchObject({ rule: "BR-15", message: ACCOUNT_ERRORS.hasTransactions });
    expect(toActionResult(error)).toEqual({
      ok: false,
      error: { code: "conflict", message: ACCOUNT_ERRORS.hasTransactions, rule: "BR-15" },
    });
    expect(await getAccount(account.id)).toEqual(account);
  });

  it.each([MISSING_ID, "abc"])("неіснуючий рахунок %j — NotFoundError", async (id) => {
    await expectError(deleteAccount(id), NotFoundError);
  });

  it("порушення FK RESTRICT (підмінене) — той самий ConflictError BR-15", async () => {
    const account = await createAccount(input());
    vi.mocked(accountRepository.deleteAccountRow).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Foreign key constraint violated", {
        code: "P2003",
        clientVersion: "7",
      }),
    );
    const error = await expectError(deleteAccount(account.id), ConflictError);
    expect(error).toMatchObject({ rule: "BR-15", message: ACCOUNT_ERRORS.hasTransactions });
    expect(await getAccount(account.id)).toEqual(account);
  });

  it("у транзакції викликача видалення відкочується разом з нею", async () => {
    const account = await createAccount(input());
    await expect(
      db.$transaction(async (tx) => {
        await deleteAccount(account.id, tx);
        throw new Error("відкат");
      }),
    ).rejects.toThrow("відкат");
    expect(await getAccount(account.id)).toEqual(account);
  });
});
