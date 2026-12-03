// Use cases рахунків (FIN-1, FIN-2, BR-15; roadmap день 9). Приймають уже розібраний Zod-схемою
// ввід (`AccountInput`; Server Action: сесія → Zod → сервіс), кидають доменні помилки з
// shared/result. Необов'язковий `tx` — для багатокрокових операцій інших сервісів (§3.3).
import { todayInKyiv } from "@/shared/dates";
import {
  db,
  isForeignKeyViolation,
  isRecordNotFound,
  isUniqueViolation,
  type Tx,
} from "@/shared/db";
import { ConflictError, NotFoundError, ValidationError } from "@/shared/result";

import type { Account } from "../domain/account";
import {
  accountHasTransactions,
  archiveAccountRow,
  deleteAccountRow,
  findAccountById,
  findAccounts,
  insertAccount,
  lockAccount,
  restoreAccountRow,
  updateAccountRow,
  type AccountData,
} from "../repository/account-repository";
import { accountIdSchema, accountNameSchema, type AccountInput } from "../schemas/account";

export const ACCOUNT_ERRORS = {
  notFound: "Рахунок не знайдено",
  duplicateName: "Рахунок з такою назвою вже є",
  restoreDuplicateName:
    "Активний рахунок з такою назвою вже є — перейменуйте один із них і спробуйте знову",
  hasTransactions: "Рахунок має транзакції — його не можна видалити, лише архівувати",
} as const;

/** Частковий унікальний індекс назви серед неархівних (міграція accounts_categories). */
const NAME_UNIQUE_INDEX = "Account_name_active_key";

function notFound(): NotFoundError {
  return new NotFoundError(ACCOUNT_ERRORS.notFound);
}

/** Некоректний UUID не дійде до БД (там це помилка типу) — для користувача це «не знайдено». */
function assertAccountId(id: string): void {
  if (!accountIdSchema.safeParse(id).success) throw notFound();
}

function toData(input: AccountInput): AccountData {
  // Назва — звичайний string, тож тип не гарантує обрізання: сервіс обрізає пробільні символи
  // сам (TECHNICAL_PLAN §7.3) — і для викликів з інших сервісів без Zod-схеми форми.
  const name = accountNameSchema.safeParse(input.name);
  if (!name.success) {
    throw new ValidationError({ name: name.error.issues.map((issue) => issue.message) });
  }
  return {
    name: name.data,
    kind: input.kind,
    openingBalance: input.openingBalance,
    // FIN-2: без дати — «сьогодні» за київським годинником.
    openingDate: input.openingDate ?? todayInKyiv(),
  };
}

/** Дубль назви серед неархівних → конфлікт поля «назва»; інші помилки — далі. */
function mapWriteError(error: unknown): never {
  if (isUniqueViolation(error, NAME_UNIQUE_INDEX)) {
    throw new ConflictError(ACCOUNT_ERRORS.duplicateName, {
      fieldErrors: { name: [ACCOUNT_ERRORS.duplicateName] },
    });
  }
  throw error;
}

export async function listAccounts(
  options: { includeArchived?: boolean } = {},
  tx?: Tx,
): Promise<Account[]> {
  return findAccounts(options, tx ?? db);
}

/** Рахунок за id (зокрема архівний); немає — `NotFoundError`. */
export async function getAccount(id: string, tx?: Tx): Promise<Account> {
  assertAccountId(id);
  const account = await findAccountById(id, tx ?? db);
  if (!account) throw notFound();
  return account;
}

export async function createAccount(input: AccountInput, tx?: Tx): Promise<Account> {
  try {
    return await insertAccount(toData(input), tx ?? db);
  } catch (error) {
    return mapWriteError(error);
  }
}

/**
 * Змінює назву, тип, початковий баланс і його дату. Архівний рахунок теж можна змінити.
 * Зміна початкового балансу змінює баланс рахунку на всіх датах (він обчислюється, §10.2).
 */
export async function updateAccount(id: string, input: AccountInput, tx?: Tx): Promise<Account> {
  assertAccountId(id);
  try {
    return await updateAccountRow(id, toData(input), tx ?? db);
  } catch (error) {
    if (isRecordNotFound(error)) throw notFound();
    return mapWriteError(error);
  }
}

/**
 * Архівує рахунок (BR-15): він зникає з виборів для нових записів, історія лишається.
 * Повторне архівування нічого не змінює (зберігається перша дата архівування).
 */
export async function archiveAccount(id: string, tx?: Tx): Promise<Account> {
  assertAccountId(id);
  const account = await archiveAccountRow(id, new Date(), tx ?? db);
  if (!account) throw notFound();
  return account;
}

/**
 * Повертає рахунок з архіву (PRODUCT Q12, день 10): він знову пропонується для нових записів.
 * Якщо його назву вже має активний рахунок — `ConflictError` без змін (назва унікальна серед
 * неархівних). Відновлення активного рахунку нічого не змінює. Після `ConflictError` транзакцію
 * викликача (`tx`) далі не використовувати: порушення унікальності в PostgreSQL її вже перервало.
 */
export async function restoreAccount(id: string, tx?: Tx): Promise<Account> {
  assertAccountId(id);
  let account: Account | null;
  try {
    account = await restoreAccountRow(id, tx ?? db);
  } catch (error) {
    if (isUniqueViolation(error, NAME_UNIQUE_INDEX)) {
      throw new ConflictError(ACCOUNT_ERRORS.restoreDuplicateName);
    }
    throw error;
  }
  if (!account) throw notFound();
  return account;
}

/**
 * Видаляє рахунок, лише якщо він не використовується в транзакціях (BR-15, AC-F6); інакше —
 * `ConflictError` з порадою архівувати. Рядок блокується до кінця транзакції БД, а FK
 * `RESTRICT` (з'явиться з моделлю Transaction, день 12) — остання лінія захисту. Після доменної
 * помилки транзакцію викликача (`tx`) далі не використовувати: порушення FK її вже перервало.
 */
export async function deleteAccount(id: string, tx?: Tx): Promise<void> {
  assertAccountId(id);
  const run = async (client: Tx) => {
    if (!(await lockAccount(id, client))) throw notFound();
    if (await accountHasTransactions(id, client)) throw hasTransactions();
    await deleteAccountRow(id, client);
  };
  try {
    if (tx) await run(tx);
    else await db.$transaction(run);
  } catch (error) {
    if (isForeignKeyViolation(error)) throw hasTransactions();
    if (isRecordNotFound(error)) throw notFound();
    throw error;
  }
}

function hasTransactions(): ConflictError {
  return new ConflictError(ACCOUNT_ERRORS.hasTransactions, { rule: "BR-15" });
}
