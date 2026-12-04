// Server Actions категорій (TECHNICAL_PLAN §5): сесія перевіряється до сервісу, ввід — схемою,
// revalidatePath — лише після успіху, клієнту — лише { id, name }. Сервіси замінено моками.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError } from "@/shared/result";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  archiveCategory: vi.fn(),
  restoreCategory: vi.fn(),
  deleteCategory: vi.fn(),
}));

vi.mock("@/shared/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../services/categories", () => ({
  createCategory: mocks.createCategory,
  renameCategory: mocks.renameCategory,
  archiveCategory: mocks.archiveCategory,
  restoreCategory: mocks.restoreCategory,
  deleteCategory: mocks.deleteCategory,
}));

import {
  archiveCategoryAction,
  createCategoryAction,
  deleteCategoryAction,
  renameCategoryAction,
  restoreCategoryAction,
} from "./categories";

const ID = "0192f5b4-7a3c-7cc1-8f00-000000000001";
const PARENT_ID = "0192f5b4-7a3c-7cc1-8f00-000000000002";
const STORED = {
  id: ID,
  name: "Таксі",
  kind: "expense",
  parentId: PARENT_ID,
  sortOrder: 0,
  archivedAt: null,
};
const PATH = "/finance/categories";

class RedirectSignal extends Error {}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireUser.mockResolvedValue({ id: "user" });
});

describe("сесія", () => {
  it.each([
    ["createCategoryAction", () => createCategoryAction({ name: "Таксі", kind: "expense" })],
    ["renameCategoryAction", () => renameCategoryAction(ID, { name: "Таксі" })],
    ["archiveCategoryAction", () => archiveCategoryAction(ID)],
    ["restoreCategoryAction", () => restoreCategoryAction(ID)],
    ["deleteCategoryAction", () => deleteCategoryAction(ID)],
  ])("%s без сесії — редірект guard'а, сервіс не викликається", async (_name, call) => {
    mocks.requireUser.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(call()).rejects.toBeInstanceOf(RedirectSignal);
    for (const service of [
      mocks.createCategory,
      mocks.renameCategory,
      mocks.archiveCategory,
      mocks.restoreCategory,
      mocks.deleteCategory,
    ]) {
      expect(service).not.toHaveBeenCalled();
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createCategoryAction", () => {
  it("розбирає ввід схемою і повертає лише id і назву", async () => {
    mocks.createCategory.mockResolvedValue(STORED);
    await expect(
      createCategoryAction({ name: " Таксі ", kind: "expense", parentId: PARENT_ID }),
    ).resolves.toEqual({ ok: true, data: { id: ID, name: "Таксі" } });
    expect(mocks.createCategory).toHaveBeenCalledWith({
      name: "Таксі",
      kind: "expense",
      parentId: PARENT_ID,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(PATH);
  });

  it("некоректний ввід — помилки полів, сервіс не викликається", async () => {
    await expect(
      createCategoryAction({ name: "", kind: "x", parentId: "abc" }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "validation",
        fieldErrors: {
          name: ["Введіть назву категорії"],
          kind: ["Оберіть тип категорії"],
          parentId: ["Оберіть батьківську категорію"],
        },
      },
    });
    expect(mocks.createCategory).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("доменна помилка — невдалий результат без revalidatePath", async () => {
    mocks.createCategory.mockRejectedValue(
      new ConflictError("Категорія з такою назвою вже є", {
        fieldErrors: { name: ["Категорія з такою назвою вже є"] },
      }),
    );
    await expect(createCategoryAction({ name: "Таксі", kind: "expense" })).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict", fieldErrors: { name: ["Категорія з такою назвою вже є"] } },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("недоменна помилка прокидається далі", async () => {
    mocks.createCategory.mockRejectedValue(new Error("connection lost"));
    await expect(createCategoryAction({ name: "Таксі", kind: "expense" })).rejects.toThrow(
      "connection lost",
    );
  });
});

describe("дії з id", () => {
  it("rename передає id і лише назву", async () => {
    mocks.renameCategory.mockResolvedValue(STORED);
    await expect(
      renameCategoryAction(ID, { name: " Таксі ", kind: "income" }),
    ).resolves.toMatchObject({ ok: true });
    expect(mocks.renameCategory).toHaveBeenCalledWith(ID, { name: "Таксі" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(PATH);
  });

  it("id не рядок — сервіс отримує порожній рядок і відповідає «не знайдено»", async () => {
    mocks.archiveCategory.mockRejectedValue(new NotFoundError("Категорію не знайдено"));
    await expect(archiveCategoryAction(42)).resolves.toEqual({
      ok: false,
      error: { code: "not_found", message: "Категорію не знайдено" },
    });
    expect(mocks.archiveCategory).toHaveBeenCalledWith("");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("archive / restore повертають id і назву та оновлюють сторінку", async () => {
    mocks.archiveCategory.mockResolvedValue(STORED);
    mocks.restoreCategory.mockResolvedValue(STORED);
    await expect(archiveCategoryAction(ID)).resolves.toEqual({
      ok: true,
      data: { id: ID, name: "Таксі" },
    });
    await expect(restoreCategoryAction(ID)).resolves.toEqual({
      ok: true,
      data: { id: ID, name: "Таксі" },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
  });

  it("delete: BR-15 — конфлікт з правилом; успіх — лише id", async () => {
    mocks.deleteCategory.mockRejectedValueOnce(
      new ConflictError("Категорія має транзакції", { rule: "BR-15" }),
    );
    await expect(deleteCategoryAction(ID)).resolves.toMatchObject({
      ok: false,
      error: { code: "conflict", rule: "BR-15" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.deleteCategory.mockResolvedValueOnce(undefined);
    await expect(deleteCategoryAction(ID)).resolves.toEqual({ ok: true, data: { id: ID } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(PATH);
  });
});
