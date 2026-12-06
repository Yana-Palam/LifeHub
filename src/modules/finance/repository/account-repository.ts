// Доступ до таблиці Account (TECHNICAL_PLAN §6): тонкі функції над Prisma з явним `select`.
// Кожна приймає `client` — `db` або `tx` сервісу. Перетворення рядка БД → доменний `Account` тут.
import { fromDbDate, toDbDate, type IsoDate } from "@/shared/dates";
import { db, type DbClient } from "@/shared/db";
import { toKopecks, type Kopecks } from "@/shared/money";

import type { Account, AccountKind } from "../domain/account";

const ACCOUNT_SELECT = {
  id: true,
  name: true,
  kind: true,
  openingBalance: true,
  openingDate: true,
  sortOrder: true,
  archivedAt: true,
} as const;

type AccountRow = {
  id: string;
  name: string;
  kind: AccountKind;
  openingBalance: number;
  openingDate: Date;
  sortOrder: number;
  archivedAt: Date | null;
};

function toAccount(row: AccountRow): Account {
  return {
    ...row,
    openingBalance: toKopecks(row.openingBalance),
    openingDate: fromDbDate(row.openingDate),
  };
}

export interface AccountData {
  name: string;
  kind: AccountKind;
  openingBalance: Kopecks;
  openingDate: IsoDate;
}

function toRowData(data: AccountData) {
  return { ...data, openingDate: toDbDate(data.openingDate) };
}

/**
 * Запит рядків рахунків за порядком показу (ще не виконаний — `PrismaPromise`), щоб сервіс міг
 * об'єднати його з іншими в пакетну транзакцію `db.$transaction([...])`. Рядки → `toAccounts`.
 */
export function accountRowsQuery(options: { includeArchived?: boolean }, client: DbClient) {
  return client.account.findMany({
    where: options.includeArchived ? undefined : { archivedAt: null },
    select: ACCOUNT_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
}

export function toAccounts(rows: readonly AccountRow[]): Account[] {
  return rows.map(toAccount);
}

/** Рахунки за порядком показу; архівні — лише з `includeArchived`. */
export async function findAccounts(
  options: { includeArchived?: boolean } = {},
  client: DbClient = db,
): Promise<Account[]> {
  return toAccounts(await accountRowsQuery(options, client));
}

export async function findAccountById(id: string, client: DbClient = db): Promise<Account | null> {
  const row = await client.account.findUnique({ where: { id }, select: ACCOUNT_SELECT });
  return row ? toAccount(row) : null;
}

/**
 * Блокує рядок рахунку до кінця транзакції (`FOR UPDATE`) і повідомляє, чи він існує.
 * Лише всередині `$transaction`: інакше блокування знімається одразу.
 */
export async function lockAccount(id: string, client: DbClient): Promise<boolean> {
  const rows = await client.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Account" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return rows.length > 0;
}

export async function insertAccount(data: AccountData, client: DbClient = db): Promise<Account> {
  const row = await client.account.create({ data: toRowData(data), select: ACCOUNT_SELECT });
  return toAccount(row);
}

/** Оновлює поля рахунку. Неіснуючий `id` — помилка Prisma P2025 (обробляє сервіс). */
export async function updateAccountRow(
  id: string,
  data: AccountData,
  client: DbClient = db,
): Promise<Account> {
  const row = await client.account.update({
    where: { id },
    data: toRowData(data),
    select: ACCOUNT_SELECT,
  });
  return toAccount(row);
}

/** Архівує рахунок, якщо він ще не архівний; повертає актуальний стан або `null`, якщо його немає. */
export async function archiveAccountRow(
  id: string,
  archivedAt: Date,
  client: DbClient = db,
): Promise<Account | null> {
  await client.account.updateMany({ where: { id, archivedAt: null }, data: { archivedAt } });
  return findAccountById(id, client);
}

/**
 * Повертає рахунок з архіву, якщо він архівний; повертає актуальний стан або `null`, якщо його
 * немає. Назва, зайнята активним рахунком, — помилка унікального індексу (обробляє сервіс).
 */
export async function restoreAccountRow(
  id: string,
  client: DbClient = db,
): Promise<Account | null> {
  await client.account.updateMany({
    where: { id, archivedAt: { not: null } },
    data: { archivedAt: null },
  });
  return findAccountById(id, client);
}

export async function deleteAccountRow(id: string, client: DbClient = db): Promise<void> {
  await client.account.delete({ where: { id }, select: { id: true } });
}

/**
 * Чи використовується рахунок у транзакціях (BR-15): як `accountId` або `toAccountId`.
 * Останній рубіж — FK `RESTRICT`: сервіс перетворює його порушення на ту саму помилку BR-15.
 */
export async function accountHasTransactions(id: string, client: DbClient = db): Promise<boolean> {
  const row = await client.transaction.findFirst({
    where: { OR: [{ accountId: id }, { toAccountId: id }] },
    select: { id: true },
  });
  return row !== null;
}
