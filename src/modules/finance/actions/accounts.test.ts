// Server Actions рахунків (TECHNICAL_PLAN §5): сесія перевіряється до сервісу, ввід — схемою,
// revalidatePath — лише після успіху, клієнту — лише { id, name }. Сервіси замінено моками.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError } from "@/shared/result";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  archiveAccount: vi.fn(),
  restoreAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));

vi.mock("@/shared/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../services/accounts", () => ({
  createAccount: mocks.createAccount,
  updateAccount: mocks.updateAccount,
  archiveAccount: mocks.archiveAccount,
  restoreAccount: mocks.restoreAccount,
  deleteAccount: mocks.deleteAccount,
}));

import {
  archiveAccountAction,
  createAccountAction,
  deleteAccountAction,
  restoreAccountAction,
  updateAccountAction,
} from "./accounts";

const ID = "0192f5b4-7a3c-7cc1-8f00-000000000001";
const STORED = {
  id: ID,
  name: "Картка",
  kind: "bank",
  openingBalance: -123450,
  openingDate: "2026-12-01",
  sortOrder: 0,
  archivedAt: null,
};
const VALUES = {
  name: " Картка ",
  kind: "bank",
  openingBalance: "−1 234,50",
  openingDate: "2026-12-01",
};

/** Помилка, якою redirect() із guard зупиняє виконання. */
class RedirectSignal extends Error {}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireUser.mockResolvedValue({ id: "user" });
});

describe("сесія", () => {
  it.each([
    ["createAccountAction", () => createAccountAction(VALUES)],
    ["updateAccountAction", () => updateAccountAction(ID, VALUES)],
    ["archiveAccountAction", () => archiveAccountAction(ID)],
    ["restoreAccountAction", () => restoreAccountAction(ID)],
    ["deleteAccountAction", () => deleteAccountAction(ID)],
  ])("%s без сесії — редірект guard'а, сервіс не викликається", async (_name, call) => {
    mocks.requireUser.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(call()).rejects.toBeInstanceOf(RedirectSignal);
    for (const service of [
      mocks.createAccount,
      mocks.updateAccount,
      mocks.archiveAccount,
      mocks.restoreAccount,
      mocks.deleteAccount,
    ]) {
      expect(service).not.toHaveBeenCalled();
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createAccountAction", () => {
  it("розбирає ввід схемою (копійки, обрізана назва), повертає лише id і назву", async () => {
    mocks.createAccount.mockResolvedValue(STORED);
    await expect(createAccountAction(VALUES)).resolves.toEqual({
      ok: true,
      data: { id: ID, name: "Картка" },
    });
    expect(mocks.createAccount).toHaveBeenCalledWith({
      name: "Картка",
      kind: "bank",
      openingBalance: -123450,
      openingDate: "2026-12-01",
    });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/finance/accounts",
      "/",
    ]);
  });

  it("некоректний ввід — помилки полів, сервіс і revalidatePath не викликаються", async () => {
    const result = await createAccountAction({ name: "", kind: "card", openingBalance: "1,234" });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "validation",
        fieldErrors: {
          name: ["Введіть назву рахунку"],
          kind: ["Оберіть тип рахунку"],
          openingBalance: ["Не більше 2 знаків після коми"],
        },
      },
    });
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("не об'єкт — помилка валідації, а не виняток", async () => {
    await expect(createAccountAction("рядок")).resolves.toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
  });

  it("доменна помилка сервісу — невдалий результат без revalidatePath", async () => {
    mocks.createAccount.mockRejectedValue(
      new ConflictError("Рахунок з такою назвою вже є", {
        fieldErrors: { name: ["Рахунок з такою назвою вже є"] },
      }),
    );
    await expect(createAccountAction(VALUES)).resolves.toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: "Рахунок з такою назвою вже є",
        fieldErrors: { name: ["Рахунок з такою назвою вже є"] },
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("недоменна помилка (збій БД) прокидається далі", async () => {
    mocks.createAccount.mockRejectedValue(new Error("connection lost"));
    await expect(createAccountAction(VALUES)).rejects.toThrow("connection lost");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("дії з id", () => {
  it("updateAccountAction передає id і розібраний ввід", async () => {
    mocks.updateAccount.mockResolvedValue(STORED);
    await expect(updateAccountAction(ID, VALUES)).resolves.toMatchObject({ ok: true });
    expect(mocks.updateAccount).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ name: "Картка" }),
    );
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/finance/accounts",
      "/",
    ]);
  });

  it("id не рядок — сервіс отримує порожній рядок і відповідає «не знайдено»", async () => {
    mocks.archiveAccount.mockRejectedValue(new NotFoundError("Рахунок не знайдено"));
    await expect(archiveAccountAction({ id: ID })).resolves.toEqual({
      ok: false,
      error: { code: "not_found", message: "Рахунок не знайдено" },
    });
    expect(mocks.archiveAccount).toHaveBeenCalledWith("");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("archive / restore повертають id і назву та оновлюють сторінку", async () => {
    mocks.archiveAccount.mockResolvedValue(STORED);
    mocks.restoreAccount.mockResolvedValue(STORED);
    await expect(archiveAccountAction(ID)).resolves.toEqual({
      ok: true,
      data: { id: ID, name: "Картка" },
    });
    await expect(restoreAccountAction(ID)).resolves.toEqual({
      ok: true,
      data: { id: ID, name: "Картка" },
    });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/finance/accounts",
      "/",
      "/finance/accounts",
      "/",
    ]);
  });

  it("restore з конфліктом назви — повідомлення без revalidatePath", async () => {
    mocks.restoreAccount.mockRejectedValue(
      new ConflictError("Активний рахунок з такою назвою вже є"),
    );
    await expect(restoreAccountAction(ID)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("delete: BR-15 — конфлікт з правилом; успіх — лише id", async () => {
    mocks.deleteAccount.mockRejectedValueOnce(
      new ConflictError("Рахунок має транзакції", { rule: "BR-15" }),
    );
    await expect(deleteAccountAction(ID)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict", rule: "BR-15" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.deleteAccount.mockResolvedValueOnce(undefined);
    await expect(deleteAccountAction(ID)).resolves.toEqual({ ok: true, data: { id: ID } });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/finance/accounts",
      "/",
    ]);
  });
});
