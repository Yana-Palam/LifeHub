// Доступ до таблиці Transaction (TECHNICAL_PLAN §6): тонкі функції над Prisma з явним `select`.
// Кожна приймає `client` — `db` або `tx` сервісу. Перетворення рядка БД → доменна `Transaction` тут.
import { fromDbDate, toDbDate, type IsoDate } from "@/shared/dates";
import { db, type DbClient } from "@/shared/db";
import { toKopecks, type Kopecks } from "@/shared/money";

import type { AccountKind } from "../domain/account";
import type { IncomeExpenseType, Transaction, TransactionType } from "../domain/transaction";

const TRANSACTION_SELECT = {
  id: true,
  type: true,
  amount: true,
  date: true,
  accountId: true,
  toAccountId: true,
  categoryId: true,
  description: true,
  clientRequestId: true,
} as const;

type TransactionRow = {
  id: string;
  type: TransactionType;
  amount: number;
  date: Date;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  description: string | null;
  clientRequestId: string;
};

function toTransaction(row: TransactionRow): Transaction {
  return { ...row, amount: toKopecks(row.amount), date: fromDbDate(row.date) };
}

/** Дані нового доходу чи витрати (переказ — день 18). */
export interface IncomeExpenseData {
  type: IncomeExpenseType;
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  categoryId: string;
  description: string | null;
  clientRequestId: string;
}

/** Вставка; дубль `clientRequestId` — помилка унікальності P2002 (обробляє сервіс). */
export async function insertTransaction(
  data: IncomeExpenseData,
  client: DbClient = db,
): Promise<Transaction> {
  const row = await client.transaction.create({
    data: { ...data, date: toDbDate(data.date) },
    select: TRANSACTION_SELECT,
  });
  return toTransaction(row);
}

export async function findTransactionByClientRequestId(
  clientRequestId: string,
  client: DbClient = db,
): Promise<Transaction | null> {
  const row = await client.transaction.findUnique({
    where: { clientRequestId },
    select: TRANSACTION_SELECT,
  });
  return row ? toTransaction(row) : null;
}

/** Стан рядка рахунку, заблокованого `lockAccountForShare`. */
export interface SharedAccount {
  id: string;
  archivedAt: Date | null;
}

/**
 * Блокує рядок рахунку від змін до кінця транзакції (`FOR SHARE`: архівування чекатиме) і
 * повертає його стан або `null`. Лише всередині `$transaction`.
 */
export async function lockAccountForShare(
  id: string,
  client: DbClient,
): Promise<SharedAccount | null> {
  const rows = await client.$queryRaw<SharedAccount[]>`
    SELECT "id", "archivedAt" FROM "Account" WHERE "id" = ${id}::uuid FOR SHARE`;
  return rows[0] ?? null;
}

/** Стан рядка категорії, заблокованого `lockCategoryForShare`. */
export interface SharedCategory {
  id: string;
  kind: IncomeExpenseType;
  archivedAt: Date | null;
  /** `null` — категорія верхнього рівня. */
  parentId: string | null;
}

/**
 * Блокує рядок категорії від змін до кінця транзакції (`FOR SHARE`) і повертає його стан або
 * `null`. Лише всередині `$transaction`.
 */
export async function lockCategoryForShare(
  id: string,
  client: DbClient,
): Promise<SharedCategory | null> {
  const rows = await client.$queryRaw<SharedCategory[]>`
    SELECT "id", "kind"::text AS "kind", "archivedAt", "parentId"
    FROM "Category" WHERE "id" = ${id}::uuid FOR SHARE`;
  return rows[0] ?? null;
}

/** Активні рахунки для вибору у формі операції (BR-15) — за порядком показу. */
export async function findActiveAccountOptions(
  client: DbClient = db,
): Promise<{ id: string; name: string; kind: AccountKind }[]> {
  return client.account.findMany({
    where: { archivedAt: null },
    select: { id: true, name: true, kind: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Id категорій, нещодавно використаних в операціях типу `type`, від найновішої (за часом
 * внесення). Групування й сортування — у SQL; `limit` обмежує кількість.
 */
export async function findRecentCategoryIds(
  type: IncomeExpenseType,
  limit: number,
  client: DbClient = db,
): Promise<string[]> {
  const rows = await client.transaction.groupBy({
    by: ["categoryId"],
    where: { type, categoryId: { not: null } },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: "desc" } },
    take: limit,
  });
  return rows.flatMap((row) => (row.categoryId ? [row.categoryId] : []));
}

/** Рахунок останньої внесеної операції доходу чи витрати; немає — `null`. */
export async function findLastUsedAccountId(client: DbClient = db): Promise<string | null> {
  const row = await client.transaction.findFirst({
    where: { type: { in: ["income", "expense"] } },
    select: { accountId: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return row?.accountId ?? null;
}
