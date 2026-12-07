// Use cases транзакцій (FIN-3, BR-1, BR-12, BR-13, BR-15; roadmap день 15 — дохід і витрата).
// Приймають уже розібраний Zod-схемою ввід (Server Action: сесія → Zod → сервіс), кидають
// доменні помилки з shared/result. Необов'язковий `tx` — для багатокрокових операцій інших
// модулів (§3.3, наприклад оформлення покупки, день 53). Тип категорії перевіряє сервіс — для
// зрозумілої помилки поля; тригер БД `Transaction_category_kind_check` — остання лінія захисту.
import { DATE_MESSAGES, isIsoDate } from "@/shared/dates";
import { db, isCheckViolation, isUniqueViolation, type Tx } from "@/shared/db";
import { isKopecks, MAX_AMOUNT_KOPECKS, PARSE_UAH_MESSAGES } from "@/shared/money";
import { ValidationError } from "@/shared/result";

import {
  INCOME_EXPENSE_TYPES,
  orderCategoryOptionsByRecentUse,
  pickDefaultAccountId,
  TRANSACTION_DESCRIPTION_MAX_LENGTH,
  type IncomeExpenseType,
  type Transaction,
  type TransactionFormOptions,
} from "../domain/transaction";
import type { CategoryOption } from "../domain/category";
import { findCategoryById } from "../repository/category-repository";
import {
  findActiveAccountOptions,
  findLastUsedAccountId,
  findRecentCategoryIds,
  findTransactionByClientRequestId,
  insertTransaction,
  lockAccountForShare,
  lockCategoryForShare,
} from "../repository/transaction-repository";
import {
  TRANSACTION_MESSAGES,
  transactionCreateSchema,
  type TransactionCreateInput,
} from "../schemas/transaction";
import { listCategoryOptions } from "./categories";

export const TRANSACTION_ERRORS = {
  accountNotFound: "Рахунок не знайдено — оберіть інший",
  accountArchived: "Рахунок в архіві — оберіть інший",
  categoryNotFound: "Категорію не знайдено — оберіть іншу",
  categoryArchived: "Категорія в архіві — оберіть іншу",
  categoryKindMismatch: "Категорія має інший тип — оберіть категорію цього типу операції",
} as const;

/** Унікальний індекс ключа ідемпотентності (міграція transactions, день 12). */
const CLIENT_REQUEST_ID_UNIQUE = "Transaction_clientRequestId_key";

/** Текст `RAISE EXCEPTION` тригера `Transaction_category_kind_check` (міграція transactions). */
const CATEGORY_KIND_TRIGGER_MESSAGES = ["Категорія транзакції має бути того самого типу"] as const;

/** Скільки нещодавно використаних категорій кожного типу враховувати для порядку у формі. */
const RECENT_CATEGORY_LIMIT = 50;

function accountError(message: string): ValidationError {
  return new ValidationError({ accountId: [message] });
}

function categoryError(message: string): ValidationError {
  return new ValidationError({ categoryId: [message] });
}

/**
 * Сервіс сам перевіряє ввід тією ж схемою: тип не гарантує обрізаного опису й суми > 0 для
 * викликів з інших сервісів без схеми форми. Схема очікує рядки, тож перевіряємо розібрані поля.
 */
function assertInput(input: TransactionCreateInput): void {
  const parsed = transactionCreateSchema
    .pick({ type: true, accountId: true, categoryId: true, clientRequestId: true })
    .safeParse(input);
  const errors: Record<string, string[]> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "_form");
      (errors[key] ??= []).push(issue.message);
    }
  }
  if (!isKopecks(input.amount) || input.amount <= 0) {
    errors.amount = [TRANSACTION_MESSAGES.amountPositive];
  } else if (input.amount > MAX_AMOUNT_KOPECKS) {
    errors.amount = [PARSE_UAH_MESSAGES.out_of_range];
  }
  if (!isIsoDate(input.date)) errors.date = [DATE_MESSAGES.invalid_date];
  if (cleanDescription(input.description).length > TRANSACTION_DESCRIPTION_MAX_LENGTH) {
    errors.description = [TRANSACTION_MESSAGES.descriptionTooLong];
  }
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
}

/** Опис без пробільних символів по краях; порожній — `""` (зберігається як `null`). */
function cleanDescription(description: string | null | undefined): string {
  return description?.trim() ?? "";
}

/**
 * Створює дохід або витрату (FIN-3) — ідемпотентно за `clientRequestId` (TECHNICAL_PLAN §5,
 * §10): якщо операцію з цим ключем уже збережено, повертає її без нового запису й без помилки
 * (зокрема коли два однакові запити йдуть паралельно). В одній транзакції БД рахунок і категорія
 * блокуються (`FOR SHARE`) і перевіряються: існують, не в архіві (BR-15), категорія — того самого
 * типу, що й операція, з активним батьком (BR-13). Порушення — `ValidationError` поля.
 *
 * З `tx` викликача паралельний дубль ключа перериває його транзакцію (PostgreSQL), тож тоді
 * помилка унікальності прокидається далі; послідовний повтор повертає наявний запис і з `tx`.
 */
export async function createTransaction(
  input: TransactionCreateInput,
  tx?: Tx,
): Promise<Transaction> {
  assertInput(input);
  const description = cleanDescription(input.description) || null;

  const run = async (client: Tx): Promise<Transaction> => {
    const existing = await findTransactionByClientRequestId(input.clientRequestId, client);
    if (existing) return existing;

    const account = await lockAccountForShare(input.accountId, client);
    if (!account) throw accountError(TRANSACTION_ERRORS.accountNotFound);
    if (account.archivedAt !== null) throw accountError(TRANSACTION_ERRORS.accountArchived);

    // Блокування в порядку «батько → підкатегорія», як в archiveCategory і restoreCategory: інакше
    // одночасні збереження операції й архівування батька можуть узаємоблокуватися. Батька
    // категорії не змінюють (PRODUCT Q13), тож parentId можна прочитати без блокування.
    const current = await findCategoryById(input.categoryId, client);
    if (!current) throw categoryError(TRANSACTION_ERRORS.categoryNotFound);
    if (current.parentId !== null) {
      const parent = await lockCategoryForShare(current.parentId, client);
      if (!parent || parent.archivedAt !== null) {
        throw categoryError(TRANSACTION_ERRORS.categoryArchived);
      }
    }
    const category = await lockCategoryForShare(input.categoryId, client);
    if (!category) throw categoryError(TRANSACTION_ERRORS.categoryNotFound);
    if (category.kind !== input.type) throw categoryError(TRANSACTION_ERRORS.categoryKindMismatch);
    if (category.archivedAt !== null) throw categoryError(TRANSACTION_ERRORS.categoryArchived);

    return insertTransaction(
      {
        type: input.type,
        amount: input.amount,
        date: input.date,
        accountId: input.accountId,
        categoryId: input.categoryId,
        description,
        clientRequestId: input.clientRequestId,
      },
      client,
    );
  };

  try {
    return tx ? await run(tx) : await db.$transaction(run);
  } catch (error) {
    if (!tx && isUniqueViolation(error, CLIENT_REQUEST_ID_UNIQUE)) {
      // Паралельний запит з тим самим ключем зберіг операцію першим (його транзакцію вже
      // зафіксовано — інакше PostgreSQL не повідомив би про дубль): повертаємо її.
      const stored = await findTransactionByClientRequestId(input.clientRequestId);
      if (stored) return stored;
    }
    if (isCheckViolation(error, CATEGORY_KIND_TRIGGER_MESSAGES)) {
      throw categoryError(TRANSACTION_ERRORS.categoryKindMismatch);
    }
    throw error;
  }
}

/**
 * Варіанти для форми доходу/витрати (BR-13, BR-15): лише активні рахунки й категорії
 * (`listCategoryOptions`), нещодавно використані категорії — першими (DESIGN.md §6), рахунок за
 * замовчуванням — останній використаний активний.
 */
export async function getTransactionFormOptions(tx?: Tx): Promise<TransactionFormOptions> {
  const client = tx ?? db;
  const loadCategories = async (type: IncomeExpenseType) =>
    orderCategoryOptionsByRecentUse(
      await listCategoryOptions(type, {}, tx),
      await findRecentCategoryIds(type, RECENT_CATEGORY_LIMIT, client),
    );
  const load = () =>
    Promise.all([
      findActiveAccountOptions(client),
      findLastUsedAccountId(client),
      ...INCOME_EXPENSE_TYPES.map(loadCategories),
    ] as const);
  // Без tx — незалежні запити паралельно (пул з'єднань): панель відкривається швидше. Інтерактивна
  // транзакція працює одним з'єднанням, тож з tx — послідовно.
  let accounts, lastUsedAccountId;
  const categories = {} as Record<IncomeExpenseType, CategoryOption[]>;
  if (tx) {
    accounts = await findActiveAccountOptions(client);
    lastUsedAccountId = await findLastUsedAccountId(client);
    for (const type of INCOME_EXPENSE_TYPES) categories[type] = await loadCategories(type);
  } else {
    const [loadedAccounts, lastUsed, ...byType] = await load();
    accounts = loadedAccounts;
    lastUsedAccountId = lastUsed;
    INCOME_EXPENSE_TYPES.forEach((type, index) => {
      categories[type] = byType[index] ?? [];
    });
  }
  return {
    accounts,
    categories,
    defaultAccountId: pickDefaultAccountId(accounts, lastUsedAccountId),
  };
}
