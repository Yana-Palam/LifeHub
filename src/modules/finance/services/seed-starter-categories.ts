// Сид стартових категорій (TECHNICAL_PLAN §7.4). Ідемпотентний: набір додається лише в порожню
// таблицю Category. Після першого запуску категорії належать користувачеві — перейменовані чи
// заархівовані стартові категорії повторний сид не повертає.
import type { PrismaClient } from "@/generated/prisma/client";

import {
  STARTER_CATEGORIES,
  type StarterCategory,
  type StarterCategoryKind,
} from "../domain/starter-categories";

export type SeedStarterCategoriesResult =
  { status: "created"; count: number } | { status: "skipped"; existing: number };

/** Ключ advisory-lock сиду категорій: два одночасні запуски виконуються по черзі. */
const SEED_LOCK_KEY = "lifehub:seed:starter-categories";

/**
 * Одна транзакція БД: або весь набір, або нічого (збій посередині не лишає половини набору).
 * Потрібен саме PrismaClient (не `tx`): функція сама відкриває транзакцію.
 */
export async function seedStarterCategories(
  client: PrismaClient,
  categories: Readonly<
    Record<StarterCategoryKind, readonly StarterCategory[]>
  > = STARTER_CATEGORIES,
): Promise<SeedStarterCategoriesResult> {
  return client.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${SEED_LOCK_KEY}))`;

      const existing = await tx.category.count();
      if (existing > 0) return { status: "skipped", existing };

      // Два пакетні INSERT замість запиту на кожну категорію: менше мережевих звернень до Neon.
      const kinds = ["expense", "income"] as const;
      const parents = await tx.category.createManyAndReturn({
        data: kinds.flatMap((kind) =>
          categories[kind].map((category, index) => ({
            name: category.name,
            kind,
            sortOrder: index,
          })),
        ),
        select: { id: true, name: true, kind: true },
      });
      // Назва верхнього рівня унікальна в межах типу (індекс Category_name_active_key),
      // тож пара (kind, name) однозначно визначає батька незалежно від порядку RETURNING.
      const parentId = new Map(
        parents.map((parent) => [`${parent.kind}:${parent.name}`, parent.id]),
      );

      const children = kinds.flatMap((kind) =>
        categories[kind].flatMap((category) =>
          (category.children ?? []).map((name, index) => ({
            name,
            kind,
            sortOrder: index,
            parentId: parentId.get(`${kind}:${category.name}`),
          })),
        ),
      );
      const { count } = await tx.category.createMany({ data: children });

      return { status: "created", count: parents.length + count };
    },
    // Запас для «прокидання» Neon і очікування advisory lock паралельним запуском.
    { maxWait: 10_000, timeout: 30_000 },
  );
}
