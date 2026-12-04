// Доступ до таблиці Category (TECHNICAL_PLAN §6): тонкі функції над Prisma з явним `select`.
// Кожна приймає `client` — `db` або `tx` сервісу.
import { db, type DbClient } from "@/shared/db";

import type { Category, CategoryKind } from "../domain/category";

const CATEGORY_SELECT = {
  id: true,
  name: true,
  kind: true,
  parentId: true,
  sortOrder: true,
  archivedAt: true,
} as const;

/** Порядок показу: `sortOrder`, далі час створення й id — щоб порядок був стабільним. */
const CATEGORY_ORDER = [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] as const;

/** Категорії (обох рівнів) за порядком показу; фільтр за типом; архівні — лише з `includeArchived`. */
export async function findCategories(
  options: { kind?: CategoryKind; includeArchived?: boolean } = {},
  client: DbClient = db,
): Promise<Category[]> {
  return client.category.findMany({
    where: {
      ...(options.kind ? { kind: options.kind } : {}),
      ...(options.includeArchived ? {} : { archivedAt: null }),
    },
    select: CATEGORY_SELECT,
    orderBy: [...CATEGORY_ORDER],
  });
}

export async function findCategoryById(
  id: string,
  client: DbClient = db,
): Promise<Category | null> {
  return client.category.findUnique({ where: { id }, select: CATEGORY_SELECT });
}

/** Стан рядка, заблокованого `lockCategory`. */
export interface LockedCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  archivedAt: Date | null;
}

/**
 * Блокує рядок категорії до кінця транзакції (`FOR UPDATE`) і повертає його стан або `null`.
 * Лише всередині `$transaction`: інакше блокування знімається одразу.
 */
export async function lockCategory(id: string, client: DbClient): Promise<LockedCategory | null> {
  const rows = await client.$queryRaw<LockedCategory[]>`
    SELECT "id", "name", "kind"::text AS "kind", "parentId", "archivedAt"
    FROM "Category" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

/** Наступний `sortOrder` серед сусідів (той самий тип і батько, зокрема архівні) — в кінець. */
export async function nextCategorySortOrder(
  kind: CategoryKind,
  parentId: string | null,
  client: DbClient = db,
): Promise<number> {
  const { _max } = await client.category.aggregate({
    where: { kind, parentId },
    _max: { sortOrder: true },
  });
  return _max.sortOrder === null ? 0 : _max.sortOrder + 1;
}

export interface CategoryData {
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  sortOrder: number;
}

export async function insertCategory(data: CategoryData, client: DbClient = db): Promise<Category> {
  return client.category.create({ data, select: CATEGORY_SELECT });
}

/** Перейменовує категорію. Неіснуючий `id` — помилка Prisma P2025 (обробляє сервіс). */
export async function renameCategoryRow(
  id: string,
  name: string,
  client: DbClient = db,
): Promise<Category> {
  return client.category.update({ where: { id }, data: { name }, select: CATEGORY_SELECT });
}

/**
 * Архівує активну категорію і її активні підкатегорії з тим самим `archivedAt` (PRODUCT Q13).
 * Повертає кількість заархівованих рядків.
 */
export async function archiveCategoryRows(
  id: string,
  archivedAt: Date,
  client: DbClient = db,
): Promise<number> {
  const { count } = await client.category.updateMany({
    where: { archivedAt: null, OR: [{ id }, { parentId: id }] },
    data: { archivedAt },
  });
  return count;
}

/**
 * Повертає з архіву категорію і (для батьківської) її підкатегорії, заархівовані разом із нею —
 * з тим самим `archivedAt` (PRODUCT Q13). Назва, зайнята активною категорією, — помилка
 * унікального індексу (обробляє сервіс).
 */
export async function restoreCategoryRows(
  id: string,
  archivedAt: Date,
  client: DbClient = db,
): Promise<number> {
  const { count } = await client.category.updateMany({
    where: { OR: [{ id }, { parentId: id, archivedAt }] },
    data: { archivedAt: null },
  });
  return count;
}

/** Чи має категорія підкатегорії — зокрема архівні (FK `RESTRICT` не дасть її видалити). */
export async function categoryHasChildren(id: string, client: DbClient = db): Promise<boolean> {
  const child = await client.category.findFirst({ where: { parentId: id }, select: { id: true } });
  return child !== null;
}

export async function deleteCategoryRow(id: string, client: DbClient = db): Promise<void> {
  await client.category.delete({ where: { id }, select: { id: true } });
}

/**
 * Чи використовується категорія в транзакціях (BR-15).
 *
 * До дня 12 таблиці Transaction немає, тому категорія завжди «без транзакцій». Коли з'явиться
 * модель Transaction, замінити тіло на запит на кшталт
 * `client.transaction.findFirst({ where: { categoryId: id }, select: { id: true } })`.
 * Останній рубіж і тоді — FK `RESTRICT`: сервіс перетворює його порушення на ту саму помилку BR-15.
 */
export async function categoryHasTransactions(id: string, client: DbClient = db): Promise<boolean> {
  void id;
  void client;
  return false;
}
