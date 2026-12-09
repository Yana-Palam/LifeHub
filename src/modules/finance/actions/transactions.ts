"use server";

// Server Actions операцій (TECHNICAL_PLAN §5, roadmap дні 15–17): сесія → Zod → сервіс →
// `ActionResult`. Клієнтські компоненти імпортують цей файл напряму (не через index.ts), щоб у
// бандл не потрапили Prisma й сервіси. Аргументи приходять від клієнта — їм не довіряємо.
// Застосунок для одного користувача (ADR 0003): в операції немає власника, тож доступ до неї
// перевіряє сесія (`requireUser()`) у кожній дії.
import { revalidatePath } from "next/cache";

import { requireUser } from "@/shared/auth";
import { todayInKyiv } from "@/shared/dates";
import type { Kopecks } from "@/shared/money";
import { ConflictError, ok, parseOrThrow, runAction, type ActionResult } from "@/shared/result";

import type {
  IncomeExpenseType,
  Transaction,
  TransactionEditData,
  TransactionFormOptions,
} from "../domain/transaction";
import type { HistoryPage } from "../domain/transaction-history";
import {
  TRANSACTION_MESSAGES,
  parseTransactionId,
  transactionCreateSchema,
  transactionUpdateSchema,
} from "../schemas/transaction";
import { historyCursorSchema } from "../schemas/transaction-history";
import { getAccountBalances } from "../services/balances";
import { listTransactionHistory } from "../services/transaction-history";
import {
  createTransaction,
  deleteTransaction,
  getTransactionEditData,
  getTransactionFormOptions,
  updateTransaction,
} from "../services/transactions";

/** Сторінки, де видно наслідки зміни операцій: історія (день 16), баланси рахунків, Dashboard. */
const AFFECTED_PATHS = ["/finance", "/finance/accounts", "/"] as const;

function revalidateAffected(): void {
  for (const path of AFFECTED_PATHS) revalidatePath(path);
}

/**
 * Після зміни чи видалення оновлюємо сторінки й тоді, коли операції вже немає (видалено в іншій
 * вкладці): інакше історія показувала б зниклий рядок. Некоректний id (`validId` = false) —
 * підроблений запит, сторінки не чіпаємо.
 */
function shouldRevalidate(result: ActionResult<unknown>, validId: boolean): boolean {
  return result.ok || (validId && result.error.code === "not_found");
}

/** Що бачить клієнт після збереження: лише те, що потрібно для повідомлень. */
export type TransactionActionData = {
  id: string;
  type: IncomeExpenseType;
  amount: Kopecks;
  accountId: string;
  /**
   * Баланс рахунку після витрати (на дату операції або сьогодні — що пізніше), щоб попередити
   * про від'ємний баланс (USER_FLOWS §2: попередження, але збереження дозволене); для доходу — `null`.
   */
  accountBalance: Kopecks | null;
};

/** Що бачить клієнт після видалення — для повідомлення «Витрату … видалено». */
export type TransactionDeleteData = {
  id: string;
  type: Transaction["type"];
  amount: Kopecks;
};

async function toActionData(transaction: Transaction): Promise<TransactionActionData> {
  if (transaction.type !== "income" && transaction.type !== "expense") {
    // Ключ уже належить переказу (з дня 18) — форма його не надсилала: це чужий ключ.
    throw new ConflictError(TRANSACTION_MESSAGES.invalidRequest);
  }
  let accountBalance: Kopecks | null = null;
  if (transaction.type === "expense") {
    const today = todayInKyiv();
    const asOf = transaction.date > today ? transaction.date : today;
    accountBalance = (await getAccountBalances({ asOf })).get(transaction.accountId) ?? null;
  }
  return {
    id: transaction.id,
    type: transaction.type,
    amount: transaction.amount,
    accountId: transaction.accountId,
    accountBalance,
  };
}

/**
 * Новий дохід або витрата (FIN-3). Ідемпотентно за `clientRequestId`: повторне надсилання
 * повертає вже створену операцію без дубля (TECHNICAL_PLAN §5, §10).
 */
export async function createTransactionAction(
  values: unknown,
): Promise<ActionResult<TransactionActionData>> {
  await requireUser();
  const result = await runAction(async () =>
    toActionData(await createTransaction(parseOrThrow(transactionCreateSchema, values))),
  );
  if (result.ok) revalidateAffected();
  return result;
}

/**
 * Зміна доходу чи витрати (FIN-3, USER_FLOWS §4, roadmap день 17): тип не змінюється — схема його
 * не приймає. Після витрати — баланс рахунку для попередження про від'ємний (USER_FLOWS §2).
 */
export async function updateTransactionAction(
  id: unknown,
  values: unknown,
): Promise<ActionResult<TransactionActionData>> {
  await requireUser();
  let validId = false;
  const result = await runAction(async () => {
    const transactionId = parseTransactionId(id);
    validId = true;
    const input = parseOrThrow(transactionUpdateSchema, values);
    return toActionData(await updateTransaction(transactionId, input));
  });
  if (shouldRevalidate(result, validId)) revalidateAffected();
  return result;
}

/** Видалення операції (USER_FLOWS §4): фізичне, підтвердження — в UI. */
export async function deleteTransactionAction(
  id: unknown,
): Promise<ActionResult<TransactionDeleteData>> {
  await requireUser();
  let validId = false;
  const result = await runAction(async (): Promise<TransactionDeleteData> => {
    const transactionId = parseTransactionId(id);
    validId = true;
    const deleted = await deleteTransaction(transactionId);
    return { id: deleted.id, type: deleted.type, amount: deleted.amount };
  });
  if (shouldRevalidate(result, validId)) revalidateAffected();
  return result;
}

/**
 * Варіанти для форми операції — щоразу свіжі при відкритті панелі: layout застосунку не
 * перерендерюється під час клієнтської навігації, тож нові рахунки й категорії інакше не з'явились би.
 */
export async function loadTransactionFormAction(): Promise<ActionResult<TransactionFormOptions>> {
  await requireUser();
  return ok(await getTransactionFormOptions());
}

/** Операція й варіанти форми для редагування (день 17) — свіжі при кожному відкритті панелі. */
export async function loadTransactionEditAction(
  id: unknown,
): Promise<ActionResult<TransactionEditData>> {
  await requireUser();
  return runAction(() => getTransactionEditData(parseTransactionId(id)));
}

/**
 * Наступна сторінка історії операцій (roadmap день 16) після курсора, який клієнт отримав з
 * попередньої сторінки. Некоректний курсор — `ValidationError` (сторінку треба оновити).
 */
export async function loadTransactionHistoryAction(
  cursor: unknown,
): Promise<ActionResult<HistoryPage>> {
  await requireUser();
  return runAction(() =>
    listTransactionHistory({ cursor: parseOrThrow(historyCursorSchema, cursor) }),
  );
}
