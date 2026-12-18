// Сервіс категорій (roadmap, день 11; FIN-5, BR-13, BR-15, AC-F6, PRODUCT Q8, Q13) на гілці
// Neon `test`. Головне: архівна категорія не пропонується у виборі (listCategoryOptions).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveCategory,
  CATEGORY_ERRORS,
  categoryCreateSchema,
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  listCategoryOptions,
  renameCategory,
  restoreCategory,
  restoreParentFirstMessage,
  seedStarterCategories,
  type CategoryCreateFormValues,
  type CategoryKind,
} from "@/modules/finance";
import * as categoryRepository from "@/modules/finance/repository/category-repository";
import { db } from "@/shared/db";
import { ConflictError, NotFoundError, toActionResult, ValidationError } from "@/shared/result";

import { resetDatabase } from "../reset-database";

// Обгортка репозиторію: окремі тести підмінюють categoryHasTransactions (щоб перевірити окремий
// шар захисту) і lockCategory (щоб дійти до тригера ієрархії повз перевірки сервісу).
vi.mock("@/modules/finance/repository/category-repository", async (importOriginal) => {
  const original = await importOriginal<typeof categoryRepository>();
  return {
    ...original,
    categoryHasTransactions: vi.fn(original.categoryHasTransactions),
    lockCategory: vi.fn(original.lockCategory),
  };
});

const MISSING_ID = "0192f5b4-7a3c-7cc1-8f00-000000000000";

function input(values: Partial<CategoryCreateFormValues> = {}) {
  return categoryCreateSchema.parse({ name: "Транспорт", kind: "expense", ...values });
}

async function create(name: string, kind: CategoryKind = "expense", parentId?: string) {
  return createCategory(input({ name, kind, parentId }));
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

async function optionIds(kind: CategoryKind = "expense", topLevelOnly = false) {
  return (await listCategoryOptions(kind, { topLevelOnly })).map((option) => option.id);
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.mocked(categoryRepository.categoryHasTransactions).mockClear();
  vi.mocked(categoryRepository.lockCategory).mockClear();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("createCategory", () => {
  it("категорія верхнього рівня і підкатегорія того самого типу (FIN-5)", async () => {
    const parent = await create("  Транспорт ");
    const child = await create("Таксі", "expense", parent.id);
    expect(parent).toMatchObject({ name: "Транспорт", kind: "expense", parentId: null });
    expect(child).toMatchObject({ name: "Таксі", kind: "expense", parentId: parent.id });
    expect(await getCategory(child.id)).toEqual(child);
  });

  it("нова категорія — остання серед сусідів (sortOrder)", async () => {
    const parent = await create("Транспорт");
    const first = await create("Таксі", "expense", parent.id);
    const second = await create("Пальне", "expense", parent.id);
    const otherTop = await create("Продукти");
    expect([first.sortOrder, second.sortOrder]).toEqual([0, 1]);
    expect([parent.sortOrder, otherTop.sortOrder]).toEqual([0, 1]);
    // Після стартового набору — в кінець списку.
    await resetDatabase();
    await seedStarterCategories(db);
    const added = await create("Спорт");
    const top = (await listCategoryOptions("expense", { topLevelOnly: true })).at(-1);
    expect(top?.id).toBe(added.id);
  });

  it("підкатегорія іншого типу — помилка поля батька", async () => {
    const salary = await create("Зарплата", "income");
    const error = await expectError(create("Таксі", "expense", salary.id), ValidationError);
    expect(error.fieldErrors).toEqual({ parentId: [CATEGORY_ERRORS.parentKindMismatch] });
  });

  it("третій рівень (Q8) — помилка поля батька", async () => {
    const parent = await create("Транспорт");
    const child = await create("Авто", "expense", parent.id);
    const error = await expectError(create("Пальне", "expense", child.id), ValidationError);
    expect(error.fieldErrors).toEqual({ parentId: [CATEGORY_ERRORS.parentIsChild] });
  });

  it("архівний або неіснуючий батько — помилка поля батька", async () => {
    const parent = await create("Транспорт");
    await archiveCategory(parent.id);
    const archived = await expectError(create("Таксі", "expense", parent.id), ValidationError);
    expect(archived.fieldErrors).toEqual({ parentId: [CATEGORY_ERRORS.parentArchived] });
    const missing = await expectError(create("Таксі", "expense", MISSING_ID), ValidationError);
    expect(missing.fieldErrors).toEqual({ parentId: [CATEGORY_ERRORS.parentNotFound] });
  });

  it("дубль назви серед активних сусідів (без урахування регістру) — конфлікт поля «назва»", async () => {
    const parent = await create("Транспорт");
    await create("Таксі", "expense", parent.id);
    const error = await expectError(create("ТАКСІ", "expense", parent.id), ConflictError);
    expect(toActionResult(error)).toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: CATEGORY_ERRORS.duplicateName,
        fieldErrors: { name: [CATEGORY_ERRORS.duplicateName] },
      },
    });
    await expectError(create("транспорт"), ConflictError);
  });

  it("апостроф у назві зберігається як ʼ: «Здоров'я» — дубль стартової «Здоровʼя» (PRODUCT Q15)", async () => {
    await seedStarterCategories(db);
    await expectError(create("Здоров'я"), ConflictError);
    await expectError(create("Здоров’я"), ConflictError);
    const sport = await create("Спорт");
    await expectError(renameCategory(sport.id, { name: "здоров'я" }), ConflictError);
    const created = await create("Обʼєднання'");
    expect(created.name).toBe("Обʼєднанняʼ");
    const renamed = await renameCategory(sport.id, { name: "Спорт і м’ячі" });
    expect(renamed.name).toBe("Спорт і мʼячі");
  });

  it("та сама назва дозволена: інший тип, інший батько, поруч з архівною", async () => {
    const transport = await create("Транспорт");
    const fun = await create("Розваги");
    await create("Інше", "expense", transport.id);
    await create("Інше", "expense", fun.id);
    await create("Інше", "income");
    const archived = await create("Книги");
    await archiveCategory(archived.id);
    await expect(create("Книги")).resolves.toMatchObject({ name: "Книги" });
  });

  it("порушення тригера ієрархії (остання лінія) — помилка поля батька, не збій", async () => {
    const salary = await create("Зарплата", "income");
    // Перевірки сервісу «бачать» батька витрат — запит доходить до тригера БД.
    vi.mocked(categoryRepository.lockCategory).mockResolvedValueOnce({
      id: salary.id,
      name: salary.name,
      kind: "expense",
      parentId: null,
      archivedAt: null,
    });
    const error = await expectError(create("Таксі", "expense", salary.id), ValidationError);
    expect(error.fieldErrors).toEqual({ parentId: [CATEGORY_ERRORS.hierarchy] });
    expect(await listCategories({ includeArchived: true })).toHaveLength(1);
  });

  it("сервіс сам обрізає й перевіряє назву (виклик без схеми форми)", async () => {
    const base = input();
    expect((await createCategory({ ...base, name: " Спорт\t" })).name).toBe("Спорт");
    const error = await expectError(createCategory({ ...base, name: " " }), ValidationError);
    expect(error.fieldErrors).toEqual({ name: ["Введіть назву категорії"] });
  });
});

describe("renameCategory", () => {
  it("змінює лише назву; тип і батько лишаються", async () => {
    const parent = await create("Транспорт");
    const child = await create("Таксі", "expense", parent.id);
    const renamed = await renameCategory(child.id, { name: " Таксі й каршеринг " });
    expect(renamed).toMatchObject({
      name: "Таксі й каршеринг",
      parentId: parent.id,
      kind: "expense",
    });
  });

  it("дубль назви — конфлікт поля; архівну можна перейменувати", async () => {
    await create("Транспорт");
    const other = await create("Авто");
    await expectError(renameCategory(other.id, { name: "транспорт" }), ConflictError);
    await archiveCategory(other.id);
    await expect(renameCategory(other.id, { name: "Транспорт" })).resolves.toMatchObject({
      name: "Транспорт",
    });
  });

  it("неіснуюча чи некоректний id — «не знайдено»", async () => {
    await expectError(renameCategory(MISSING_ID, { name: "Х" }), NotFoundError);
    await expectError(renameCategory("abc", { name: "Х" }), NotFoundError);
  });
});

describe("архівування і вибір (BR-15)", () => {
  it("архівна категорія не пропонується у виборі", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    const fuel = await create("Пальне", "expense", parent.id);
    expect(await optionIds()).toEqual([parent.id, taxi.id, fuel.id]);

    const archived = await archiveCategory(taxi.id);
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(await optionIds()).toEqual([parent.id, fuel.id]);
    // Історія лишається: категорія є в повному списку.
    expect((await listCategories({ includeArchived: true })).map((c) => c.id)).toContain(taxi.id);
    expect((await listCategories()).map((c) => c.id)).not.toContain(taxi.id);
  });

  it("архівування батьківської архівує й підкатегорії з тим самим часом (Q13)", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    const other = await create("Продукти");
    const archived = await archiveCategory(parent.id);
    expect((await getCategory(taxi.id)).archivedAt).toEqual(archived.archivedAt);
    expect(await optionIds()).toEqual([other.id]);
    expect(await optionIds("expense", true)).toEqual([other.id]);
  });

  it("повторне архівування нічого не змінює", async () => {
    const category = await create("Транспорт");
    const first = await archiveCategory(category.id);
    const second = await archiveCategory(category.id);
    expect(second.archivedAt).toEqual(first.archivedAt);
  });

  it("вибір лише свого типу", async () => {
    const expense = await create("Транспорт");
    const income = await create("Зарплата", "income");
    expect(await optionIds("expense")).toEqual([expense.id]);
    expect(await optionIds("income")).toEqual([income.id]);
  });

  it("неіснуюча категорія — «не знайдено»", async () => {
    await expectError(archiveCategory(MISSING_ID), NotFoundError);
  });
});

describe("restoreCategory (Q13)", () => {
  it("батьківська повертається з підкатегоріями, заархівованими разом, але не з раніше заархівованими", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    const fuel = await create("Пальне", "expense", parent.id);
    await archiveCategory(fuel.id);
    // Різний час архівування.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await archiveCategory(parent.id);

    const restored = await restoreCategory(parent.id);
    expect(restored.archivedAt).toBeNull();
    expect(await optionIds()).toEqual([parent.id, taxi.id]);
    expect((await getCategory(fuel.id)).archivedAt).not.toBeNull();

    await restoreCategory(fuel.id);
    expect(await optionIds()).toEqual([parent.id, taxi.id, fuel.id]);
  });

  it("підкатегорію архівної батьківської відновити не можна", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    await archiveCategory(parent.id);
    const error = await expectError(restoreCategory(taxi.id), ConflictError);
    expect(error.message).toBe(restoreParentFirstMessage("Транспорт"));
    expect((await getCategory(taxi.id)).archivedAt).not.toBeNull();
  });

  it("назва зайнята активною — конфлікт, нічого не змінюється (разом з підкатегоріями)", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    await archiveCategory(parent.id);
    await create("ТРАНСПОРТ");
    const error = await expectError(restoreCategory(parent.id), ConflictError);
    expect(error.message).toBe(CATEGORY_ERRORS.restoreDuplicateName);
    expect((await getCategory(parent.id)).archivedAt).not.toBeNull();
    expect((await getCategory(taxi.id)).archivedAt).not.toBeNull();
  });

  it("відновлення активної нічого не змінює; неіснуюча — «не знайдено»", async () => {
    const category = await create("Транспорт");
    await expect(restoreCategory(category.id)).resolves.toMatchObject({ archivedAt: null });
    await expectError(restoreCategory(MISSING_ID), NotFoundError);
  });
});

describe("deleteCategory (BR-15, AC-F6)", () => {
  it("категорію без посилань видаляє", async () => {
    const category = await create("Транспорт");
    await deleteCategory(category.id);
    await expectError(getCategory(category.id), NotFoundError);
  });

  it("категорію з підкатегоріями (зокрема архівними) не видаляє", async () => {
    const parent = await create("Транспорт");
    const taxi = await create("Таксі", "expense", parent.id);
    await archiveCategory(taxi.id);
    const error = await expectError(deleteCategory(parent.id), ConflictError);
    expect(error.message).toBe(CATEGORY_ERRORS.hasChildren);
    await deleteCategory(taxi.id);
    await deleteCategory(parent.id);
    expect(await listCategories({ includeArchived: true })).toEqual([]);
  });

  it("категорію з транзакціями не видаляє — конфлікт з правилом BR-15", async () => {
    const category = await create("Транспорт");
    vi.mocked(categoryRepository.categoryHasTransactions).mockResolvedValueOnce(true);
    const error = await expectError(deleteCategory(category.id), ConflictError);
    expect(error.rule).toBe("BR-15");
    expect(error.message).toBe(CATEGORY_ERRORS.hasTransactions);
    await expect(getCategory(category.id)).resolves.toMatchObject({ id: category.id });
  });

  it("неіснуюча чи некоректний id — «не знайдено»", async () => {
    await expectError(deleteCategory(MISSING_ID), NotFoundError);
    await expectError(deleteCategory("abc"), NotFoundError);
  });
});
