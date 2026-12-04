// Use cases категорій (FIN-5, BR-13, BR-15, PRODUCT Q8, Q13; roadmap день 11). Приймають уже
// розібраний Zod-схемою ввід, кидають доменні помилки з shared/result. Необов'язковий `tx` —
// для багатокрокових операцій інших сервісів (§3.3). Ієрархію (2 рівні, тип як у батька)
// перевіряє сервіс із блокуванням батька — для зрозумілих помилок полів; тригер БД
// `Category_hierarchy_check` лишається останньою лінією захисту.
import { Prisma } from "@/generated/prisma/client";
import {
  db,
  isForeignKeyViolation,
  isRecordNotFound,
  isUniqueViolation,
  type Tx,
} from "@/shared/db";
import { ConflictError, NotFoundError, ValidationError } from "@/shared/result";

import {
  toCategoryOptions,
  type Category,
  type CategoryKind,
  type CategoryOption,
} from "../domain/category";
import {
  archiveCategoryRows,
  categoryHasChildren,
  categoryHasTransactions,
  deleteCategoryRow,
  findCategories,
  findCategoryById,
  insertCategory,
  lockCategory,
  nextCategorySortOrder,
  renameCategoryRow,
  restoreCategoryRows,
} from "../repository/category-repository";
import {
  categoryIdSchema,
  categoryNameSchema,
  type CategoryCreateInput,
  type CategoryRenameInput,
} from "../schemas/category";

export const CATEGORY_ERRORS = {
  notFound: "Категорію не знайдено",
  duplicateName: "Категорія з такою назвою вже є",
  restoreDuplicateName:
    "Активна категорія з такою назвою вже є — перейменуйте одну з них і спробуйте знову",
  parentNotFound: "Батьківську категорію не знайдено",
  parentArchived: "Батьківська категорія в архіві — оберіть іншу",
  parentIsChild: "Підкатегорія не може мати власних підкатегорій — оберіть основну категорію",
  parentKindMismatch: "Батьківська категорія має інший тип",
  hierarchy: "Категорії мають не більше двох рівнів, підкатегорія — того самого типу",
  hasChildren:
    "Категорія має підкатегорії — спершу видаліть їх або архівуйте категорію разом з ними",
  hasTransactions: "Категорія має транзакції — її не можна видалити, лише архівувати",
} as const;

/** Перед відновленням підкатегорії — відновити батьківську (PRODUCT Q13). */
export function restoreParentFirstMessage(parentName: string): string {
  return `Спершу відновіть категорію «${parentName}»`;
}

/** Частковий унікальний індекс назви серед неархівних сусідів (міграція accounts_categories). */
const NAME_UNIQUE_INDEX = "Category_name_active_key";
/** SQLSTATE `check_violation` — так тригер ієрархії `Category_hierarchy_check` повідомляє про порушення. */
const CHECK_VIOLATION = "23514";
/** FK підкатегорії на батька (`RESTRICT`). */
const PARENT_FOREIGN_KEY = "Category_parentId_fkey";

function notFound(): NotFoundError {
  return new NotFoundError(CATEGORY_ERRORS.notFound);
}

/** Некоректний UUID не дійде до БД (там це помилка типу) — для користувача це «не знайдено». */
function assertCategoryId(id: string): void {
  if (!categoryIdSchema.safeParse(id).success) throw notFound();
}

/** Сервіс сам обрізає й перевіряє назву — і для викликів з інших сервісів без схеми форми. */
function cleanName(name: string): string {
  const parsed = categoryNameSchema.safeParse(name);
  if (!parsed.success) {
    throw new ValidationError({ name: parsed.error.issues.map((issue) => issue.message) });
  }
  return parsed.data;
}

function parentError(message: string): ValidationError {
  return new ValidationError({ parentId: [message] });
}

/**
 * Тексти `RAISE EXCEPTION` тригера `Category_hierarchy_check` (міграція accounts_categories).
 * Адаптер pg не передає назву обмеження для помилок тригера — лише SQLSTATE і повідомлення.
 */
const HIERARCHY_MESSAGES = [
  "не більше двох рівнів",
  "того самого типу",
  "Категорію з підкатегоріями",
] as const;

/**
 * Порушення тригера ієрархії: SQLSTATE 23514 (`check_violation`) у
 * `meta.driverAdapterError.cause` (Prisma 7 + адаптер pg, код Prisma P2039) і текст тригера.
 */
function isHierarchyViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const cause = (error.meta?.driverAdapterError as { cause?: unknown } | undefined)?.cause as
    { originalCode?: unknown; originalMessage?: unknown } | undefined;
  if (cause?.originalCode !== CHECK_VIOLATION) return false;
  const message = typeof cause.originalMessage === "string" ? cause.originalMessage : "";
  return HIERARCHY_MESSAGES.some((text) => message.includes(text));
}

/** Дубль назви серед активних сусідів → конфлікт поля «назва»; ієрархія → поле батька. */
function mapWriteError(error: unknown): never {
  if (isUniqueViolation(error, NAME_UNIQUE_INDEX)) {
    throw new ConflictError(CATEGORY_ERRORS.duplicateName, {
      fieldErrors: { name: [CATEGORY_ERRORS.duplicateName] },
    });
  }
  if (isHierarchyViolation(error)) throw parentError(CATEGORY_ERRORS.hierarchy);
  throw error;
}

/** Виконує `run` у транзакції викликача або у власній. */
async function inTransaction<T>(tx: Tx | undefined, run: (client: Tx) => Promise<T>): Promise<T> {
  return tx ? run(tx) : db.$transaction(run);
}

/** Категорії (обох рівнів) за порядком показу; архівні — лише з `includeArchived`. */
export async function listCategories(
  options: { kind?: CategoryKind; includeArchived?: boolean } = {},
  tx?: Tx,
): Promise<Category[]> {
  return findCategories(options, tx ?? db);
}

/**
 * Варіанти для вибору категорії типу `kind` (BR-13, BR-15): лише активні, підкатегорії — лише
 * активних батьків. `topLevelOnly` — лише верхній рівень (вибір батька нової підкатегорії).
 * Єдине джерело варіантів для всіх форм: архівна категорія не пропонується у виборі.
 */
export async function listCategoryOptions(
  kind: CategoryKind,
  options: { topLevelOnly?: boolean } = {},
  tx?: Tx,
): Promise<CategoryOption[]> {
  return toCategoryOptions(await findCategories({ kind }, tx ?? db), kind, options);
}

/** Категорія за id (зокрема архівна); немає — `NotFoundError`. */
export async function getCategory(id: string, tx?: Tx): Promise<Category> {
  assertCategoryId(id);
  const category = await findCategoryById(id, tx ?? db);
  if (!category) throw notFound();
  return category;
}

/**
 * Створює категорію верхнього рівня або підкатегорію (FIN-5). Батько має існувати, бути
 * активним, верхнього рівня (Q8) і того самого типу; рядок батька блокується до кінця
 * транзакції, щоб його не заархівували паралельно. Нова категорія — остання серед сусідів.
 */
export async function createCategory(input: CategoryCreateInput, tx?: Tx): Promise<Category> {
  const name = cleanName(input.name);
  const { kind, parentId } = input;
  try {
    return await inTransaction(tx, async (client) => {
      if (parentId !== null) {
        if (!categoryIdSchema.safeParse(parentId).success) {
          throw parentError(CATEGORY_ERRORS.parentNotFound);
        }
        const parent = await lockCategory(parentId, client);
        if (!parent) throw parentError(CATEGORY_ERRORS.parentNotFound);
        if (parent.archivedAt !== null) throw parentError(CATEGORY_ERRORS.parentArchived);
        if (parent.parentId !== null) throw parentError(CATEGORY_ERRORS.parentIsChild);
        if (parent.kind !== kind) throw parentError(CATEGORY_ERRORS.parentKindMismatch);
      }
      const sortOrder = await nextCategorySortOrder(kind, parentId, client);
      return insertCategory({ name, kind, parentId, sortOrder }, client);
    });
  } catch (error) {
    return mapWriteError(error);
  }
}

/** Перейменовує категорію (зокрема архівну). Тип і батько не змінюються (PRODUCT Q13). */
export async function renameCategory(
  id: string,
  input: CategoryRenameInput,
  tx?: Tx,
): Promise<Category> {
  assertCategoryId(id);
  const name = cleanName(input.name);
  try {
    return await renameCategoryRow(id, name, tx ?? db);
  } catch (error) {
    if (isRecordNotFound(error)) throw notFound();
    return mapWriteError(error);
  }
}

/**
 * Архівує категорію (BR-15): вона зникає з виборів, історія лишається. Батьківська архівується
 * разом з активними підкатегоріями, з однаковим часом архівування (PRODUCT Q13). Повторне
 * архівування нічого не змінює.
 */
export async function archiveCategory(id: string, tx?: Tx): Promise<Category> {
  assertCategoryId(id);
  return inTransaction(tx, async (client) => {
    const locked = await lockCategory(id, client);
    if (!locked) throw notFound();
    if (locked.archivedAt === null) await archiveCategoryRows(id, new Date(), client);
    return getCategory(id, client);
  });
}

/**
 * Повертає категорію з архіву (PRODUCT Q13). Батьківська повертається з підкатегоріями,
 * заархівованими разом із нею; підкатегорію архівної батьківської відновити не можна. Назва,
 * зайнята активною категорією, — `ConflictError` без змін. Відновлення активної нічого не
 * змінює. Після `ConflictError` транзакцію викликача (`tx`) далі не використовувати.
 */
export async function restoreCategory(id: string, tx?: Tx): Promise<Category> {
  assertCategoryId(id);
  try {
    return await inTransaction(tx, async (client) => {
      // Блокування завжди в порядку «батько → підкатегорія», як в archiveCategory: інакше
      // одночасні відновлення підкатегорії й архівування батька можуть узаємоблокуватися.
      // Батька категорії не змінюють (PRODUCT Q13), тож parentId можна прочитати без блокування.
      const current = await findCategoryById(id, client);
      if (!current) throw notFound();
      const parent =
        current.parentId !== null ? await lockCategory(current.parentId, client) : null;
      const locked = await lockCategory(id, client);
      if (!locked) throw notFound();
      if (locked.archivedAt !== null) {
        if (parent && parent.archivedAt !== null) {
          throw new ConflictError(restoreParentFirstMessage(parent.name));
        }
        await restoreCategoryRows(id, locked.archivedAt, client);
      }
      return getCategory(id, client);
    });
  } catch (error) {
    if (isUniqueViolation(error, NAME_UNIQUE_INDEX)) {
      throw new ConflictError(CATEGORY_ERRORS.restoreDuplicateName);
    }
    throw error;
  }
}

/**
 * Видаляє категорію, лише якщо вона не має підкатегорій (зокрема архівних) і не використовується
 * в транзакціях (BR-15, AC-F6); інакше — `ConflictError` з порадою архівувати. Рядок
 * блокується до кінця транзакції БД; FK `RESTRICT` — остання лінія захисту. Після доменної
 * помилки транзакцію викликача (`tx`) далі не використовувати.
 */
export async function deleteCategory(id: string, tx?: Tx): Promise<void> {
  assertCategoryId(id);
  try {
    await inTransaction(tx, async (client) => {
      if (!(await lockCategory(id, client))) throw notFound();
      if (await categoryHasChildren(id, client)) {
        throw new ConflictError(CATEGORY_ERRORS.hasChildren);
      }
      if (await categoryHasTransactions(id, client)) throw hasTransactions();
      await deleteCategoryRow(id, client);
    });
  } catch (error) {
    if (isForeignKeyViolation(error, PARENT_FOREIGN_KEY)) {
      throw new ConflictError(CATEGORY_ERRORS.hasChildren);
    }
    if (isForeignKeyViolation(error)) throw hasTransactions();
    if (isRecordNotFound(error)) throw notFound();
    throw error;
  }
}

function hasTransactions(): ConflictError {
  return new ConflictError(CATEGORY_ERRORS.hasTransactions, { rule: "BR-15" });
}
