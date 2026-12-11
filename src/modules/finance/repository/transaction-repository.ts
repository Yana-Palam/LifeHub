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

/** Дані нового доходу чи витрати. */
export interface IncomeExpenseData {
  type: IncomeExpenseType;
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  categoryId: string;
  description: string | null;
  clientRequestId: string;
}

/** Дані нового переказу (день 18): два рахунки, без категорії (BR-13, BR-14). */
export interface TransferData {
  type: "transfer";
  amount: Kopecks;
  date: IsoDate;
  /** Рахунок «звідки». */
  accountId: string;
  /** Рахунок «куди», відмінний від `accountId`. */
  toAccountId: string;
  description: string | null;
  clientRequestId: string;
}

/** Вставка; дубль `clientRequestId` — помилка унікальності P2002 (обробляє сервіс). */
export async function insertTransaction(
  data: IncomeExpenseData | TransferData,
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

export async function findTransactionById(
  id: string,
  client: DbClient = db,
): Promise<Transaction | null> {
  const row = await client.transaction.findUnique({ where: { id }, select: TRANSACTION_SELECT });
  return row ? toTransaction(row) : null;
}

/**
 * Блокує рядок операції до кінця транзакції (одночасні зміна й видалення виконуються по черзі) і
 * повертає її або `null`. `"delete"` — `FOR UPDATE`; `"update"` — `FOR NO KEY UPDATE`: ключ
 * не змінюється, тож вставки в таблиці з FK на операцію (з дня 53) не чекатимуть. Лише всередині
 * `$transaction`.
 */
export async function lockTransactionForUpdate(
  id: string,
  client: DbClient,
  purpose: "update" | "delete",
): Promise<Transaction | null> {
  const rows =
    purpose === "delete"
      ? await client.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "Transaction" WHERE "id" = ${id}::uuid FOR UPDATE`
      : await client.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "Transaction" WHERE "id" = ${id}::uuid FOR NO KEY UPDATE`;
  return rows[0] ? findTransactionById(id, client) : null;
}

/** Нові значення доходу чи витрати; тип і ключ ідемпотентності не змінюються (день 17). */
export interface IncomeExpenseUpdateData {
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  categoryId: string;
  description: string | null;
}

/** Нові значення переказу (день 19): два рахунки, без категорії; тип і ключ не змінюються. */
export interface TransferUpdateData {
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  toAccountId: string;
  description: string | null;
}

export async function updateTransactionRow(
  id: string,
  data: IncomeExpenseUpdateData | TransferUpdateData,
  client: DbClient = db,
): Promise<Transaction> {
  const row = await client.transaction.update({
    where: { id },
    data: { ...data, date: toDbDate(data.date) },
    select: TRANSACTION_SELECT,
  });
  return toTransaction(row);
}

/** Фізичне видалення (USER_FLOWS §4); немає запису — P2025 (обробляє сервіс). */
export async function deleteTransactionRow(
  id: string,
  client: DbClient = db,
): Promise<Transaction> {
  const row = await client.transaction.delete({ where: { id }, select: TRANSACTION_SELECT });
  return toTransaction(row);
}
