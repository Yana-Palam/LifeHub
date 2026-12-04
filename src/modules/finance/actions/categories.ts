"use server";

// Server Actions категорій (TECHNICAL_PLAN §5, roadmap день 11): сесія → Zod → сервіс →
// `ActionResult`, після успіху — `revalidatePath` сторінки категорій. Клієнтські компоненти
// імпортують цей файл напряму (не через index.ts), щоб у бандл не потрапили Prisma й сервіси.
// Аргументи приходять від клієнта — їм не довіряємо: ввід розбирає схема, id перевіряє сервіс.
import { revalidatePath } from "next/cache";

import { requireUser } from "@/shared/auth";
import { parseOrThrow, runAction, type ActionResult } from "@/shared/result";

import { categoryCreateSchema, categoryRenameSchema } from "../schemas/category";
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  renameCategory,
  restoreCategory,
} from "../services/categories";

/** Шлях сторінки категорій — оновлюється після кожної зміни (не експортується: файл "use server"). */
const CATEGORIES_PATH = "/finance/categories";

/** Що бачить клієнт після дії: лише те, що потрібно для повідомлення. */
export type CategoryActionData = { id: string; name: string };

function toData(category: { id: string; name: string }): CategoryActionData {
  return { id: category.id, name: category.name };
}

/** Некоректне значення id сервіс сам перетворить на «Категорію не знайдено». */
function asId(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Створення категорії чи підкатегорії (FIN-5). Дубль назви — помилка поля «назва». */
export async function createCategoryAction(
  values: unknown,
): Promise<ActionResult<CategoryActionData>> {
  await requireUser();
  const result = await runAction(async () =>
    toData(await createCategory(parseOrThrow(categoryCreateSchema, values))),
  );
  if (result.ok) revalidatePath(CATEGORIES_PATH);
  return result;
}

/** Перейменування (тип і батько не змінюються, PRODUCT Q13). */
export async function renameCategoryAction(
  id: unknown,
  values: unknown,
): Promise<ActionResult<CategoryActionData>> {
  await requireUser();
  const result = await runAction(async () =>
    toData(await renameCategory(asId(id), parseOrThrow(categoryRenameSchema, values))),
  );
  if (result.ok) revalidatePath(CATEGORIES_PATH);
  return result;
}

/** Архівування (BR-15): батьківська — разом з підкатегоріями (PRODUCT Q13). */
export async function archiveCategoryAction(
  id: unknown,
): Promise<ActionResult<CategoryActionData>> {
  await requireUser();
  const result = await runAction(async () => toData(await archiveCategory(asId(id))));
  if (result.ok) revalidatePath(CATEGORIES_PATH);
  return result;
}

/** Відновлення з архіву (PRODUCT Q13). */
export async function restoreCategoryAction(
  id: unknown,
): Promise<ActionResult<CategoryActionData>> {
  await requireUser();
  const result = await runAction(async () => toData(await restoreCategory(asId(id))));
  if (result.ok) revalidatePath(CATEGORIES_PATH);
  return result;
}

/** Видалення — лише без підкатегорій і транзакцій (BR-15, AC-F6). */
export async function deleteCategoryAction(id: unknown): Promise<ActionResult<{ id: string }>> {
  await requireUser();
  const result = await runAction(async () => {
    const categoryId = asId(id);
    await deleteCategory(categoryId);
    return { id: categoryId };
  });
  if (result.ok) revalidatePath(CATEGORIES_PATH);
  return result;
}
