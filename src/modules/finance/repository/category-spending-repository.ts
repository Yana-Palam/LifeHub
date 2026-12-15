// Витрати за категоріями (roadmap день 24; TECHNICAL_PLAN §9.3, §15): суми рахує PostgreSQL
// (`GROUP BY categoryId` + `SUM`), транзакції в JS не завантажуються. Запити повертаються ще не
// виконаними (`PrismaPromise`), щоб сервіс узяв їх одним узгодженим знімком.
import { toDbDate, type DateRange } from "@/shared/dates";
import type { DbClient } from "@/shared/db";
import { toKopecks } from "@/shared/money";

import type { CategoryAmount } from "../domain/category-spending";

/** Суми витрат за категорією операції в періоді (включно). Лише `expense` — без переказів (BR-2). */
export function expenseByCategoryQuery(range: DateRange, client: DbClient) {
  return client.transaction.groupBy({
    by: ["categoryId"],
    where: {
      type: "expense",
      date: { gte: toDbDate(range.start), lte: toDbDate(range.end) },
    },
    _sum: { amount: true },
  });
}

/** Усі категорії витрат, зокрема архівні: їхні фактичні витрати лишаються в підсумках (BR-15). */
export function expenseCategoriesQuery(client: DbClient) {
  return client.category.findMany({
    where: { kind: "expense" },
    select: { id: true, name: true, parentId: true, archivedAt: true },
  });
}

type ExpenseByCategoryRow = { categoryId: string | null; _sum: { amount: number | null } };

/** Рядки агрегації → суми в копійках. Витрата завжди має категорію (BR-13, CHECK у БД). */
export function toCategoryAmounts(rows: readonly ExpenseByCategoryRow[]): CategoryAmount[] {
  return rows.map((row) => {
    if (row.categoryId === null) {
      throw new Error("Витрата без категорії порушує BR-13");
    }
    return { categoryId: row.categoryId, amount: toKopecks(row._sum.amount ?? 0) };
  });
}
