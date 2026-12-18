// Сид стартових категорій (TECHNICAL_PLAN §7.4). Ідемпотентний: набір додається лише в порожню
// таблицю Category. Після першого запуску категорії належать користувачеві — перейменовані чи
// заархівовані стартові категорії повторний сид не повертає.
// День 27: запити до БД — у repository/category-repository.ts (TECHNICAL_PLAN §3.3).
import type { RootDbClient } from "@/shared/db";

import {
  STARTER_CATEGORIES,
  type StarterCategory,
  type StarterCategoryKind,
} from "../domain/starter-categories";
import {
  countCategories,
  insertSubcategories,
  insertTopLevelCategories,
  lockStarterCategorySeed,
} from "../repository/category-repository";

export type SeedStarterCategoriesResult =
  { status: "created"; count: number } | { status: "skipped"; existing: number };

/**
 * Одна транзакція БД: або весь набір, або нічого (збій посередині не лишає половини набору).
 * Потрібен саме кореневий клієнт (не `tx`): функція сама відкриває транзакцію.
 */
export async function seedStarterCategories(
  client: RootDbClient,
  categories: Readonly<
    Record<StarterCategoryKind, readonly StarterCategory[]>
  > = STARTER_CATEGORIES,
): Promise<SeedStarterCategoriesResult> {
  return client.$transaction(
    async (tx) => {
      await lockStarterCategorySeed(tx);

      const existing = await countCategories(tx);
      if (existing > 0) return { status: "skipped", existing };

      // Два пакетні INSERT замість запиту на кожну категорію: менше мережевих звернень до Neon.
      const kinds = ["expense", "income"] as const;
      const parents = await insertTopLevelCategories(
        kinds.flatMap((kind) =>
          categories[kind].map((category, index) => ({
            name: category.name,
            kind,
            sortOrder: index,
          })),
        ),
        tx,
      );
      // Назва верхнього рівня унікальна в межах типу (індекс Category_name_active_key),
      // тож пара (kind, name) однозначно визначає батька незалежно від порядку RETURNING.
      const parentIds = new Map(
        parents.map((parent) => [`${parent.kind}:${parent.name}`, parent.id]),
      );
      const parentIdOf = (kind: StarterCategoryKind, name: string): string => {
        const id = parentIds.get(`${kind}:${name}`);
        // Неможливо: кожен батько щойно вставлений у цій транзакції. Помилка відкочує весь набір.
        if (id === undefined) throw new Error(`Сид категорій: не знайдено батька «${name}».`);
        return id;
      };

      const count = await insertSubcategories(
        kinds.flatMap((kind) =>
          categories[kind].flatMap((category) =>
            (category.children ?? []).map((name, index) => ({
              name,
              kind,
              sortOrder: index,
              parentId: parentIdOf(kind, category.name),
            })),
          ),
        ),
        tx,
      );

      return { status: "created", count: parents.length + count };
    },
    // Запас для «прокидання» Neon і очікування advisory lock паралельним запуском.
    { maxWait: 10_000, timeout: 30_000 },
  );
}
