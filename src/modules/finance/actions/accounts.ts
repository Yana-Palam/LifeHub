"use server";

// Server Actions рахунків (TECHNICAL_PLAN §5, roadmap день 10): сесія → Zod → сервіс →
// `ActionResult`, після успіху — `revalidatePath` сторінки рахунків і Dashboard. Клієнтські компоненти
// імпортують цей файл напряму (не через index.ts), щоб у бандл не потрапили Prisma й сервіси.
// Аргументи приходять від клієнта — їм не довіряємо: ввід розбирає схема, id перевіряє сервіс.
import { revalidatePath } from "next/cache";

import { requireUser } from "@/shared/auth";
import { parseOrThrow, runAction, type ActionResult } from "@/shared/result";

import { accountInputSchema } from "../schemas/account";
import {
  archiveAccount,
  createAccount,
  deleteAccount,
  restoreAccount,
  updateAccount,
} from "../services/accounts";

/** Сторінки, що показують рахунки, — оновлюються після кожної зміни: сторінка рахунків і
 * Dashboard (загальний баланс, день 23). Файл "use server" експортує лише асинхронні функції,
 * тому константа не експортується. */
const AFFECTED_PATHS = ["/finance/accounts", "/"] as const;

function revalidateAccounts(): void {
  for (const path of AFFECTED_PATHS) revalidatePath(path);
}

/** Що бачить клієнт після дії: лише те, що потрібно для повідомлення. */
export type AccountActionData = { id: string; name: string };

function toData(account: { id: string; name: string }): AccountActionData {
  return { id: account.id, name: account.name };
}

/**
 * Окремий рядок id: Server Action можна викликати й не з нашої форми, тож тип не гарантований.
 * Некоректне значення сервіс сам перетворить на «Рахунок не знайдено».
 */
function asId(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Створення рахунку (FIN-1, FIN-2). Дубль назви — помилка поля «назва» (рішення дня 9). */
export async function createAccountAction(
  values: unknown,
): Promise<ActionResult<AccountActionData>> {
  await requireUser();
  const result = await runAction(async () =>
    toData(await createAccount(parseOrThrow(accountInputSchema, values))),
  );
  if (result.ok) revalidateAccounts();
  return result;
}

export async function updateAccountAction(
  id: unknown,
  values: unknown,
): Promise<ActionResult<AccountActionData>> {
  await requireUser();
  const result = await runAction(async () =>
    toData(await updateAccount(asId(id), parseOrThrow(accountInputSchema, values))),
  );
  if (result.ok) revalidateAccounts();
  return result;
}

/** Архівування (BR-15): рахунок зникає з виборів, історія лишається. */
export async function archiveAccountAction(id: unknown): Promise<ActionResult<AccountActionData>> {
  await requireUser();
  const result = await runAction(async () => toData(await archiveAccount(asId(id))));
  if (result.ok) revalidateAccounts();
  return result;
}

/** Відновлення з архіву (PRODUCT Q12). */
export async function restoreAccountAction(id: unknown): Promise<ActionResult<AccountActionData>> {
  await requireUser();
  const result = await runAction(async () => toData(await restoreAccount(asId(id))));
  if (result.ok) revalidateAccounts();
  return result;
}

/** Видалення — лише без транзакцій (BR-15, AC-F6); інакше конфлікт з порадою архівувати. */
export async function deleteAccountAction(id: unknown): Promise<ActionResult<{ id: string }>> {
  await requireUser();
  const result = await runAction(async () => {
    const accountId = asId(id);
    await deleteAccount(accountId);
    return { id: accountId };
  });
  if (result.ok) revalidateAccounts();
  return result;
}
