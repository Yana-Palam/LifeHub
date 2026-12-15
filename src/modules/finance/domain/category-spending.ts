// Витрати за категоріями (DSH-4, FIN-9, PRODUCT §10.2; roadmap день 24) — чиста функція без I/O.
// SQL рахує суми за категорією операції; тут підкатегорії згортаються в батьківські: «витрати
// категорії включають витрати її підкатегорій». Той самий факт знадобиться бюджетам (день 30).
import type { DateRange } from "@/shared/dates";
import { add, type Kopecks } from "@/shared/money";

import type { Category } from "./category";

/** Сума витрат однієї категорії операції (результат SQL-агрегації). */
export interface CategoryAmount {
  categoryId: string;
  amount: Kopecks;
}

/** Що потрібно знати про категорію для згортання. */
export type SpendingCategory = Pick<Category, "id" | "name" | "parentId" | "archivedAt">;

/** Витрати категорії верхнього рівня разом з її підкатегоріями. */
export interface CategorySpending {
  /** Категорія верхнього рівня (або підкатегорія-сирота, якої батька немає у вводі). */
  categoryId: string;
  name: string;
  amount: Kopecks;
  /** Категорія в архіві: фактичні витрати лишаються (BR-15), але її не пропонують для нових. */
  archived: boolean;
}

/** Витрати за категоріями календарного місяця. */
export interface MonthCategorySpending {
  month: DateRange;
  /** Усі витрати місяця = сума `categories` (без переказів, BR-2). */
  total: Kopecks;
  /** Від більшої суми до меншої. */
  categories: CategorySpending[];
}

const NAME_COLLATOR = new Intl.Collator("uk");

/**
 * Згортає суми підкатегорій у батьківські (2 рівні, Q8): сума батька = його власні витрати +
 * витрати всіх підкатегорій, зокрема архівних. Підкатегорія, чийого батька немає у вводі, не
 * губиться — рахується окремо як верхній рівень (як у `buildCategoryTree`). Порядок — за сумою
 * спадно, за рівних — за назвою, далі за id. Категорії з нульовою сумою не повертаються.
 * Рядок з невідомою категорією — помилка: без неї гроші зникли б із підсумку.
 */
export function rollUpCategorySpending(
  rows: readonly CategoryAmount[],
  categories: readonly SpendingCategory[],
): CategorySpending[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<string, CategorySpending>();
  for (const row of rows) {
    const category = byId.get(row.categoryId);
    if (!category) {
      throw new Error(`Категорію ${row.categoryId} не знайдено серед категорій витрат`);
    }
    const parent = category.parentId === null ? undefined : byId.get(category.parentId);
    const target = parent ?? category;
    const current = totals.get(target.id);
    totals.set(target.id, {
      categoryId: target.id,
      name: target.name,
      amount: current ? add(current.amount, row.amount) : row.amount,
      archived: target.archivedAt !== null,
    });
  }
  return [...totals.values()]
    .filter((item) => item.amount > 0)
    .sort(
      (a, b) =>
        b.amount - a.amount ||
        NAME_COLLATOR.compare(a.name, b.name) ||
        (a.categoryId < b.categoryId ? -1 : a.categoryId > b.categoryId ? 1 : 0),
    );
}
