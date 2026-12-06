// SQL-агрегація сум транзакцій для балансів рахунків (TECHNICAL_PLAN §9.3, §15; roadmap день 13).
// Суми рахує PostgreSQL (`GROUP BY` + `SUM` з умовою `date ≤ asOf`) — транзакції в JS не
// завантажуються. Сума `SUM(int4)` у PostgreSQL — `int8`, тож агрегати > 2^31 коп. не переповнюються.
import { toDbDate, type IsoDate } from "@/shared/dates";
import type { DbClient } from "@/shared/db";
import { add, toKopecks } from "@/shared/money";

import { EMPTY_MOVEMENT_TOTALS, type AccountMovementTotals } from "../domain/balance";
import type { TransactionType } from "../domain/transaction";

/**
 * Два запити агрегації (ще не виконані — `PrismaPromise`): суми за `(accountId, type)` і суми
 * переказів за `toAccountId`. Сервіс виконує їх разом із запитом рахунків в одній пакетній
 * транзакції (узгоджений знімок); результат перетворює `toMovementTotals`.
 */
export function movementTotalsQueries(asOf: IsoDate, client: DbClient) {
  const date = { lte: toDbDate(asOf) };
  const outgoing = client.transaction.groupBy({
    by: ["accountId", "type"],
    where: { date },
    _sum: { amount: true },
  });
  const incoming = client.transaction.groupBy({
    by: ["toAccountId"],
    where: { type: "transfer", toAccountId: { not: null }, date },
    _sum: { amount: true },
  });
  return [outgoing, incoming] as const;
}

type OutgoingRow = { accountId: string; type: TransactionType; _sum: { amount: number | null } };
type IncomingRow = { toAccountId: string | null; _sum: { amount: number | null } };

/** На який підсумок рахунку «звідки» йде сума транзакції цього типу. */
function outgoingKey(type: TransactionType): keyof AccountMovementTotals {
  switch (type) {
    case "income":
      return "income";
    case "expense":
      return "expense";
    case "transfer":
      return "transferOut";
    default: {
      const unexpected: never = type;
      throw new Error(`Невідомий тип транзакції: ${String(unexpected)}`);
    }
  }
}

/**
 * Рядки агрегації → підсумки кожного рахунку (за ключем `accountId`). Рахунку без транзакцій у
 * результаті немає — для нього підсумки нульові (`EMPTY_MOVEMENT_TOTALS`).
 */
export function toMovementTotals(
  outgoing: readonly OutgoingRow[],
  incoming: readonly IncomingRow[],
): Map<string, AccountMovementTotals> {
  const result = new Map<string, AccountMovementTotals>();
  const update = (accountId: string, key: keyof AccountMovementTotals, value: number | null) => {
    const current = result.get(accountId) ?? { ...EMPTY_MOVEMENT_TOTALS };
    current[key] = add(current[key], toKopecks(value ?? 0));
    result.set(accountId, current);
  };
  for (const row of outgoing) update(row.accountId, outgoingKey(row.type), row._sum.amount);
  for (const row of incoming) {
    if (row.toAccountId !== null) update(row.toAccountId, "transferIn", row._sum.amount);
  }
  return result;
}

/** Підсумки рахунків на дату — два запити послідовно (у `tx` викликача або без транзакції). */
export async function sumAccountMovements(
  asOf: IsoDate,
  client: DbClient,
): Promise<Map<string, AccountMovementTotals>> {
  const [outgoingQuery, incomingQuery] = movementTotalsQueries(asOf, client);
  const outgoing = await outgoingQuery;
  const incoming = await incomingQuery;
  return toMovementTotals(outgoing, incoming);
}
