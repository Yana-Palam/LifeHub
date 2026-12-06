// Баланси рахунків (PRODUCT §10.2, FIN-2, BR-2; roadmap день 13). Баланс не зберігається:
// він обчислюється з початкового балансу й SQL-агрегатів транзакцій на дату (за замовчуванням —
// сьогодні за Києвом; транзакції з майбутньою датою потрапляють у баланс у свій день, Q11).
import { todayInKyiv, type IsoDate } from "@/shared/dates";
import { db, type Tx } from "@/shared/db";
import type { Kopecks } from "@/shared/money";

import type { AccountWithBalance } from "../domain/account";
import { computeAccountBalance, EMPTY_MOVEMENT_TOTALS } from "../domain/balance";
import { accountRowsQuery, toAccounts } from "../repository/account-repository";
import { movementTotalsQueries, toMovementTotals } from "../repository/balance-repository";

export interface BalanceOptions {
  /** Дата балансу (включно). Без неї — сьогодні за Києвом. */
  asOf?: IsoDate;
}

/**
 * Рахунки за порядком показу з балансом на дату; архівні — лише з `includeArchived`.
 *
 * Без `tx` три запити (рахунки й дві агрегації) йдуть однією пакетною транзакцією з
 * `RepeatableRead` — узгоджений знімок без інтерактивної транзакції (і її тайм-аутів). З `tx`
 * запити виконуються в транзакції викликача з її рівнем ізоляції: за `ReadCommitted` знімок між
 * запитами не гарантується, тож для узгодженості викликач сам обирає `RepeatableRead`.
 */
export async function listAccountsWithBalances(
  options: BalanceOptions & { includeArchived?: boolean } = {},
  tx?: Tx,
): Promise<AccountWithBalance[]> {
  const asOf = options.asOf ?? todayInKyiv();
  const client = tx ?? db;
  const accountsQuery = accountRowsQuery({ includeArchived: options.includeArchived }, client);
  const [outgoingQuery, incomingQuery] = movementTotalsQueries(asOf, client);

  let rows, outgoing, incoming;
  if (tx) {
    // В інтерактивній транзакції — послідовно: вона працює одним з'єднанням.
    rows = await accountsQuery;
    outgoing = await outgoingQuery;
    incoming = await incomingQuery;
  } else {
    [rows, outgoing, incoming] = await db.$transaction(
      [accountsQuery, outgoingQuery, incomingQuery],
      { isolationLevel: "RepeatableRead" },
    );
  }

  const totals = toMovementTotals(outgoing, incoming);
  return toAccounts(rows).map((account) => ({
    ...account,
    balance: computeAccountBalance(
      account.openingBalance,
      totals.get(account.id) ?? EMPTY_MOVEMENT_TOTALS,
    ),
  }));
}

/** Баланси всіх рахунків (зокрема архівних) на дату: `accountId` → баланс. */
export async function getAccountBalances(
  options: BalanceOptions = {},
  tx?: Tx,
): Promise<Map<string, Kopecks>> {
  const accounts = await listAccountsWithBalances({ ...options, includeArchived: true }, tx);
  return new Map(accounts.map((account) => [account.id, account.balance]));
}
