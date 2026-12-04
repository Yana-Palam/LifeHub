import type { Metadata } from "next";

import { listCategories, listCategoryOptions, type CategoryKind } from "@/modules/finance";
import { requireUser } from "@/shared/auth";
// UI модуля — напряму з файлу компонента (index.ts модуля лишається без React, див. коментар там).
import { CategoriesView } from "@/modules/finance/components/categories-view";

export const metadata: Metadata = { title: "Категорії" };

/** Тип із URL (`?kind=income`); будь-що інше — витрати (вкладка за замовчуванням). */
function parseKind(value: string | string[] | undefined): CategoryKind {
  return value === "income" ? "income" : "expense";
}

/**
 * Категорії (roadmap день 11; FIN-5, BR-15, PRODUCT Q13): усі, включно з архівними, — блоки
 * ділить екран. Варіанти вибору батька — лише з `listCategoryOptions` (архівних там немає).
 */
export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації.
  await requireUser();
  const kind = parseKind((await searchParams).kind);
  const [categories, expenseParents, incomeParents] = await Promise.all([
    listCategories({ includeArchived: true }),
    listCategoryOptions("expense", { topLevelOnly: true }),
    listCategoryOptions("income", { topLevelOnly: true }),
  ]);
  return (
    <CategoriesView
      kind={kind}
      categories={categories}
      parentOptions={{ expense: expenseParents, income: incomeParents }}
    />
  );
}
