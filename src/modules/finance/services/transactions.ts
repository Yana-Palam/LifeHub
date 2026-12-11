// Use cases транзакцій (FIN-3, FIN-4, BR-1, BR-2, BR-12…BR-15; roadmap день 15 — дохід і
// витрата, день 17 — редагування й видалення, день 18 — переказ). Приймають уже розібраний
// Zod-схемою ввід (Server Action: сесія → Zod → сервіс), кидають доменні помилки з shared/result.
// Необов'язковий `tx` — для багатокрокових операцій інших модулів (§3.3, наприклад оформлення
// покупки, день 53). Тип категорії перевіряє сервіс — для зрозумілої помилки поля; тригер БД
// `Transaction_category_kind_check` — остання лінія захисту.
import { DATE_MESSAGES, isIsoDate } from "@/shared/dates";
import { db, isCheckViolation, isUniqueViolation, type Tx } from "@/shared/db";
import { isKopecks, MAX_AMOUNT_KOPECKS, PARSE_UAH_MESSAGES } from "@/shared/money";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/shared/result";

import {
  INCOME_EXPENSE_TYPES,
  isReferenceAllowed,
  isSameAccountTransfer,
  orderCategoryOptionsByRecentUse,
  pickDefaultAccountId,
  TRANSACTION_DESCRIPTION_MAX_LENGTH,
  type IncomeExpenseType,
  type Transaction,
  type TransactionAccountOption,
  type TransactionEditData,
  type TransactionFormOptions,
} from "../domain/transaction";
import type { CategoryOption } from "../domain/category";
import { findAccountById } from "../repository/account-repository";
import { findCategoryById } from "../repository/category-repository";
import {
  deleteTransactionRow,
  findActiveAccountOptions,
  findLastUsedAccountId,
  findRecentCategoryIds,
  findTransactionByClientRequestId,
  findTransactionById,
  insertTransaction,
  lockAccountForShare,
  lockCategoryForShare,
  lockTransactionForUpdate,
  updateTransactionRow,
} from "../repository/transaction-repository";
import {
  TRANSACTION_MESSAGES,
  transactionCreateSchema,
  parseTransactionId,
  transactionUpdateSchema,
  TRANSFER_MESSAGES,
  transferFieldsSchema,
  type TransactionCreateInput,
  type TransactionUpdateInput,
  type TransferCreateInput,
  type TransferUpdateInput,
} from "../schemas/transaction";
import { listCategoryOptions } from "./categories";

export const TRANSACTION_ERRORS = {
  accountNotFound: "Рахунок не знайдено — оберіть інший",
  accountArchived: "Рахунок в архіві — оберіть інший",
  categoryNotFound: "Категорію не знайдено — оберіть іншу",
  categoryArchived: "Категорія в архіві — оберіть іншу",
  categoryKindMismatch: "Категорія має інший тип — оберіть категорію цього типу операції",
  transferNotEditable: "Це переказ — змініть його формою переказу",
  notTransfer: "Це не переказ — змініть операцію формою доходу чи витрати",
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

function notFound(): NotFoundError {
  return new NotFoundError(TRANSACTION_MESSAGES.notFound);
}

/** Помилки Zod — за першим сегментом шляху (поля форми). */
function collectIssues(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  errors: Record<string, string[]>,
): void {
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "_form");
    (errors[key] ??= []).push(issue.message);
  }
}

/**
 * Сума, дата й опис — спільні для створення й зміни. Сервіс перевіряє їх сам: тип не гарантує
 * обрізаного опису й суми > 0 для викликів з інших сервісів без схеми форми.
 */
function collectValueErrors(
  input: Pick<TransactionCreateInput, "amount" | "date" | "description">,
  errors: Record<string, string[]>,
): void {
  if (!isKopecks(input.amount) || input.amount <= 0) {
    errors.amount = [TRANSACTION_MESSAGES.amountPositive];
  } else if (input.amount > MAX_AMOUNT_KOPECKS) {
    errors.amount = [PARSE_UAH_MESSAGES.out_of_range];
  }
  if (!isIsoDate(input.date)) errors.date = [DATE_MESSAGES.invalid_date];
  if (cleanDescription(input.description).length > TRANSACTION_DESCRIPTION_MAX_LENGTH) {
    errors.description = [TRANSACTION_MESSAGES.descriptionTooLong];
  }
}

function throwIfErrors(errors: Record<string, string[]>): void {
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
}

/** Схема очікує рядки, тож перевіряємо нею лише поля-ідентифікатори, а решту — окремо. */
function assertCreateInput(input: TransactionCreateInput): void {
  const errors: Record<string, string[]> = {};
  const parsed = transactionCreateSchema
    .pick({ type: true, accountId: true, categoryId: true, clientRequestId: true })
    .safeParse(input);
  if (!parsed.success) collectIssues(parsed.error.issues, errors);
  collectValueErrors(input, errors);
  throwIfErrors(errors);
}

function assertUpdateInput(input: TransactionUpdateInput): void {
  const errors: Record<string, string[]> = {};
  const parsed = transactionUpdateSchema
    .pick({ accountId: true, categoryId: true })
    .safeParse(input);
  if (!parsed.success) collectIssues(parsed.error.issues, errors);
  collectValueErrors(input, errors);
  throwIfErrors(errors);
}

/** Опис без пробільних символів по краях; порожній — `""` (зберігається як `null`). */
function cleanDescription(description: string | null | undefined): string {
  return description?.trim() ?? "";
}

/**
 * Блокує (`FOR SHARE`) і перевіряє рахунок і категорію операції: існують, категорія — типу
 * операції (BR-13), не в архіві й з активним батьком (BR-15). `current` — рахунок і категорія
 * операції, що редагується: їх можна лишити, навіть якщо вони вже в архіві (PRODUCT Q17).
 * Порушення — `ValidationError` поля. Лише всередині транзакції БД.
 */
async function checkReferences(
  client: Tx,
  input: { type: IncomeExpenseType; accountId: string; categoryId: string },
  current: { accountId: string; categoryId: string } | null,
): Promise<void> {
  const account = await lockAccountForShare(input.accountId, client);
  if (!account) throw accountError(TRANSACTION_ERRORS.accountNotFound);
  if (
    !isReferenceAllowed(
      { id: account.id, archived: account.archivedAt !== null },
      current?.accountId ?? null,
    )
  ) {
    throw accountError(TRANSACTION_ERRORS.accountArchived);
  }

  const currentCategoryId = current?.categoryId ?? null;
  // Блокування в порядку «батько → підкатегорія», як в archiveCategory і restoreCategory: інакше
  // одночасні збереження операції й архівування батька можуть узаємоблокуватися. Батька
  // категорії не змінюють (PRODUCT Q13), тож parentId можна прочитати без блокування.
  const found = await findCategoryById(input.categoryId, client);
  if (!found) throw categoryError(TRANSACTION_ERRORS.categoryNotFound);
  if (found.parentId !== null) {
    const parent = await lockCategoryForShare(found.parentId, client);
    const parentArchived = !parent || parent.archivedAt !== null;
    if (!isReferenceAllowed({ id: found.id, archived: parentArchived }, currentCategoryId)) {
      throw categoryError(TRANSACTION_ERRORS.categoryArchived);
    }
  }
  const category = await lockCategoryForShare(input.categoryId, client);
  if (!category) throw categoryError(TRANSACTION_ERRORS.categoryNotFound);
  if (category.kind !== input.type) throw categoryError(TRANSACTION_ERRORS.categoryKindMismatch);
  if (
    !isReferenceAllowed(
      { id: category.id, archived: category.archivedAt !== null },
      currentCategoryId,
    )
  ) {
    throw categoryError(TRANSACTION_ERRORS.categoryArchived);
  }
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
  assertCreateInput(input);
  const description = cleanDescription(input.description) || null;

  const run = async (client: Tx): Promise<Transaction> => {
    const existing = await findTransactionByClientRequestId(input.clientRequestId, client);
    if (existing) return existing;

    await checkReferences(client, input, null);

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
 * Порушення `Transaction_type_check` під час вставки переказу: категорії в ньому немає, рахунок
 * «куди» заданий, тож лишається лише той самий рахунок (BR-14). Текст — назва обмеження в
 * повідомленні PostgreSQL (міграція transactions, день 12).
 */
const TRANSFER_TYPE_CHECK_MESSAGES = ["Transaction_type_check"] as const;

function sameAccountError(): BusinessRuleError {
  return new BusinessRuleError("BR-14", TRANSFER_MESSAGES.sameAccount, {
    toAccountId: [TRANSFER_MESSAGES.sameAccount],
  });
}

/**
 * Ввід переказу від будь-якого викликача: поля-ідентифікатори — схемою, сума, дата й опис — як у
 * доходу/витрати; далі BR-14 (окремо — щоб помилка мала код правила).
 */
function assertTransferInput(input: TransferCreateInput | TransferUpdateInput): void {
  const errors: Record<string, string[]> = {};
  const parsed = (
    "clientRequestId" in input
      ? transferFieldsSchema.pick({ accountId: true, toAccountId: true, clientRequestId: true })
      : transferFieldsSchema.pick({ accountId: true, toAccountId: true })
  ).safeParse(input);
  if (!parsed.success) collectIssues(parsed.error.issues, errors);
  collectValueErrors(input, errors);
  throwIfErrors(errors);
  if (isSameAccountTransfer(input.accountId, input.toAccountId)) throw sameAccountError();
}

/**
 * Блокує (`FOR SHARE`) і перевіряє обидва рахунки переказу: існують і не в архіві (BR-15) —
 * інакше `ValidationError` відповідного поля (обидва поля одразу). `FOR SHARE` змушує архівування
 * чи видалення рахунку чекати кінця переказу. Спільні блокування між собою не конфліктують, тож
 * сталий порядок (за id) — запас на випадок майбутніх ексклюзивних блокувань двох рахунків.
 * `current` — рахунки переказу, що редагується (день 19): поточний архівний рахунок можна лишити
 * в тій самій ролі (PRODUCT Q17). Лише всередині транзакції БД.
 */
async function checkTransferAccounts(
  client: Tx,
  input: { accountId: string; toAccountId: string },
  current: { accountId: string; toAccountId: string } | null,
): Promise<void> {
  const fields = [
    ["accountId", input.accountId],
    ["toAccountId", input.toAccountId],
  ] as const;
  const ordered = [...fields].sort(([, a], [, b]) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  const errors: Record<string, string[]> = {};
  for (const [field, id] of ordered) {
    const account = await lockAccountForShare(id, client);
    if (!account) errors[field] = [TRANSACTION_ERRORS.accountNotFound];
    else if (
      !isReferenceAllowed(
        { id: account.id, archived: account.archivedAt !== null },
        current?.[field] ?? null,
      )
    ) {
      errors[field] = [TRANSACTION_ERRORS.accountArchived];
    }
  }
  throwIfErrors(errors);
}

/**
 * Створює переказ між власними рахунками (FIN-4, USER_FLOWS §3): рівно один запис `transfer` без
 * категорії (BR-1, BR-13), що зменшує баланс рахунку «звідки» й збільшує баланс рахунку «куди» на
 * ту саму суму й не входить у доходи й витрати (BR-2). Рахунки різні (BR-14 —
 * `BusinessRuleError` з помилкою поля `toAccountId`), обидва існують і не в архіві (BR-15 —
 * помилка поля). Від'ємний баланс рахунку «звідки» дозволено (PRODUCT Q9).
 *
 * Ідемпотентно за `clientRequestId`, як `createTransaction`: повтор (зокрема паралельний) повертає
 * наявний запис; з `tx` викликача паралельний дубль перериває його транзакцію — помилка
 * прокидається. Повтор повертає запис з цим ключем будь-якого типу — як `createTransaction`
 * (форма має генерувати новий ключ для кожного типу, день 19). Перевірка й вставка — в одній
 * транзакції БД; `Transaction_type_check` — остання лінія захисту BR-14: після такої помилки
 * (як і після дубля ключа) транзакцію викликача (`tx`) PostgreSQL уже перервав — далі її не
 * використовувати.
 */
export async function createTransfer(input: TransferCreateInput, tx?: Tx): Promise<Transaction> {
  assertTransferInput(input);
  const description = cleanDescription(input.description) || null;

  const run = async (client: Tx): Promise<Transaction> => {
    const existing = await findTransactionByClientRequestId(input.clientRequestId, client);
    if (existing) return existing;

    await checkTransferAccounts(client, input, null);

    return insertTransaction(
      {
        type: "transfer",
        amount: input.amount,
        date: input.date,
        accountId: input.accountId,
        toAccountId: input.toAccountId,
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
      // Паралельний запит з тим самим ключем зберіг операцію першим — повертаємо її.
      const stored = await findTransactionByClientRequestId(input.clientRequestId);
      if (stored) return stored;
    }
    if (isCheckViolation(error, TRANSFER_TYPE_CHECK_MESSAGES)) throw sameAccountError();
    throw error;
  }
}

/**
 * Змінює переказ (FIN-4, USER_FLOWS §4, roadmap день 19): суму, дату, обидва рахунки й опис. Тип
 * не змінюється: дохід чи витрата — `ConflictError` (їх змінює `updateTransaction`). В одній
 * транзакції БД переказ блокується (`FOR NO KEY UPDATE`), рахунки — `FOR SHARE`, як під час
 * створення: різні (BR-14 — `BusinessRuleError`), існують і не в архіві, але поточний архівний
 * рахунок можна лишити в тій самій ролі (BR-15, PRODUCT Q17). Немає операції — `NotFoundError`.
 * Баланси обох рахунків не зберігаються — перераховуються самі (PRODUCT §10.2).
 */
export async function updateTransfer(
  id: string,
  input: TransferUpdateInput,
  tx?: Tx,
): Promise<Transaction> {
  parseTransactionId(id);
  assertTransferInput(input);
  const description = cleanDescription(input.description) || null;

  const run = async (client: Tx): Promise<Transaction> => {
    const current = await lockTransactionForUpdate(id, client, "update");
    if (!current) throw notFound();
    if (current.type !== "transfer" || current.toAccountId === null) {
      throw new ConflictError(TRANSACTION_ERRORS.notTransfer);
    }
    await checkTransferAccounts(client, input, {
      accountId: current.accountId,
      toAccountId: current.toAccountId,
    });
    return updateTransactionRow(
      id,
      {
        amount: input.amount,
        date: input.date,
        accountId: input.accountId,
        toAccountId: input.toAccountId,
        description,
      },
      client,
    );
  };

  try {
    return tx ? await run(tx) : await db.$transaction(run);
  } catch (error) {
    if (isCheckViolation(error, TRANSFER_TYPE_CHECK_MESSAGES)) throw sameAccountError();
    throw error;
  }
}

/** Тип операції, яку можна редагувати формою доходу/витрати; переказ — `null` (дні 18–19). */
function editableType(transaction: Transaction): IncomeExpenseType | null {
  return transaction.type === "income" || transaction.type === "expense" ? transaction.type : null;
}

/**
 * Змінює дохід або витрату (FIN-3, USER_FLOWS §4): суму, дату, рахунок, категорію й опис. Тип не
 * змінюється — категорія має бути типу самої операції (BR-13). В одній транзакції БД операція
 * блокується (`FOR UPDATE`), рахунок і категорія — як під час створення; нові архівні рахунок чи
 * категорія відхиляються, а поточні архівні можна лишити (BR-15, PRODUCT Q17). Немає операції —
 * `NotFoundError`; переказ — `ConflictError` (його змінює `updateTransfer`, день 19). Баланс не
 * зберігається, тож перераховується з нових даних сам (PRODUCT §10.2).
 */
export async function updateTransaction(
  id: string,
  input: TransactionUpdateInput,
  tx?: Tx,
): Promise<Transaction> {
  parseTransactionId(id);
  assertUpdateInput(input);
  const description = cleanDescription(input.description) || null;

  const run = async (client: Tx): Promise<Transaction> => {
    const current = await lockTransactionForUpdate(id, client, "update");
    if (!current) throw notFound();
    const type = editableType(current);
    if (!type || current.categoryId === null) {
      throw new ConflictError(TRANSACTION_ERRORS.transferNotEditable);
    }
    await checkReferences(
      client,
      { type, accountId: input.accountId, categoryId: input.categoryId },
      { accountId: current.accountId, categoryId: current.categoryId },
    );
    return updateTransactionRow(
      id,
      {
        amount: input.amount,
        date: input.date,
        accountId: input.accountId,
        categoryId: input.categoryId,
        description,
      },
      client,
    );
  };

  try {
    return tx ? await run(tx) : await db.$transaction(run);
  } catch (error) {
    if (isCheckViolation(error, CATEGORY_KIND_TRIGGER_MESSAGES)) {
      throw categoryError(TRANSACTION_ERRORS.categoryKindMismatch);
    }
    throw error;
  }
}

/**
 * Видаляє операцію фізично (USER_FLOWS §4: відновлення немає — UI питає підтвердження) і
 * повертає видалений запис для повідомлення. Немає операції (зокрема повторне видалення) —
 * `NotFoundError`. Баланс рахунку перераховується без неї сам.
 */
export async function deleteTransaction(id: string, tx?: Tx): Promise<Transaction> {
  parseTransactionId(id);
  const run = async (client: Tx): Promise<Transaction> => {
    if (!(await lockTransactionForUpdate(id, client, "delete"))) throw notFound();
    return deleteTransactionRow(id, client);
  };
  return tx ? run(tx) : db.$transaction(run);
}

/** Поточний рахунок операції, якщо його вже немає серед активних варіантів (архів, Q17). */
async function archivedAccountOption(
  options: TransactionFormOptions,
  accountId: string,
): Promise<TransactionAccountOption | null> {
  if (options.accounts.some((account) => account.id === accountId)) return null;
  const account = await findAccountById(accountId);
  return account ? { id: account.id, name: account.name, kind: account.kind } : null;
}

/**
 * Дані форми редагування (дні 17, 19): операція, свіжі варіанти форми й поточні рахунки чи
 * категорія, якщо їх уже немає серед активних варіантів (архів — PRODUCT Q17). Для переказу —
 * обидва рахунки окремо за роллю. Немає операції — `NotFoundError`.
 */
export async function getTransactionEditData(id: string): Promise<TransactionEditData> {
  parseTransactionId(id);
  const transaction = await findTransactionById(id);
  if (!transaction) throw notFound();

  if (transaction.type === "transfer") {
    const toAccountId = transaction.toAccountId;
    // CHECK `Transaction_type_check` гарантує рахунок «куди» в переказі.
    if (toAccountId === null) throw new ConflictError(TRANSACTION_ERRORS.notTransfer);
    const options = await getTransactionFormOptions();
    return {
      transaction: {
        id: transaction.id,
        type: "transfer",
        amount: transaction.amount,
        date: transaction.date,
        accountId: transaction.accountId,
        toAccountId,
        description: transaction.description,
      },
      options,
      archivedFromAccount: await archivedAccountOption(options, transaction.accountId),
      archivedToAccount: await archivedAccountOption(options, toAccountId),
    };
  }

  const type = editableType(transaction);
  const categoryId = transaction.categoryId;
  if (!type || categoryId === null) {
    // Недосяжно: CHECK `Transaction_type_check` вимагає категорію в доході й витраті.
    throw new Error(`Операція ${transaction.id} без категорії — порушено інваріант БД`);
  }

  const options = await getTransactionFormOptions();
  const archivedAccount = await archivedAccountOption(options, transaction.accountId);

  let archivedCategory: CategoryOption | null = null;
  if (!options.categories[type].some((option) => option.id === categoryId)) {
    const category = await findCategoryById(categoryId);
    if (category) {
      const parent = category.parentId ? await findCategoryById(category.parentId) : null;
      archivedCategory = {
        id: category.id,
        name: category.name,
        kind: category.kind,
        parentId: category.parentId,
        parentName: parent?.name ?? null,
      };
    }
  }

  return {
    transaction: {
      id: transaction.id,
      type,
      amount: transaction.amount,
      date: transaction.date,
      accountId: transaction.accountId,
      categoryId,
      description: transaction.description,
    },
    options,
    archivedAccount,
    archivedCategory,
  };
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
