// Транзакція — доменні типи й чисті правила без I/O (BR-1, BR-12, BR-13; TECHNICAL_PLAN §7.1).
// Модель — день 12, баланс — день 13, форма доходу/витрати — день 15, переказ — день 18.
import type { IsoDate } from "@/shared/dates";
import type { Kopecks } from "@/shared/money";

import type { AccountKind } from "./account";
import type { CategoryOption } from "./category";

/** Типи транзакції (BR-1). Збігаються з enum `TransactionType` у schema.prisma. */
export const TRANSACTION_TYPES = ["income", "expense", "transfer"] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/**
 * Типи з категорією — дохід і витрата (BR-13); значення збігаються з типом категорії
 * (`CategoryKind`). Порядок — як у формі: витрата перша, бо вона за замовчуванням (DESIGN.md §5).
 */
export const INCOME_EXPENSE_TYPES = ["expense", "income"] as const;

export type IncomeExpenseType = (typeof INCOME_EXPENSE_TYPES)[number];

export const TRANSACTION_TYPE_LABELS: Readonly<Record<TransactionType, string>> = {
  expense: "Витрата",
  income: "Дохід",
  transfer: "Переказ",
};

/** Опис операції: `null` — без опису, інакше 1–500 символів (`Transaction_description_check`). */
export const TRANSACTION_DESCRIPTION_MAX_LENGTH = 500;

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Завжди > 0 (BR-12); напрямок визначає тип. */
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  /** Рахунок «куди» — лише для переказу. */
  toAccountId: string | null;
  /** Категорія доходу/витрати; для переказу — `null` (BR-13). */
  categoryId: string | null;
  description: string | null;
  clientRequestId: string;
}

/** Рахунок у виборі форми операції — лише активний (BR-15). */
export interface TransactionAccountOption {
  id: string;
  name: string;
  kind: AccountKind;
}

/** Що потрібно формі доходу/витрати: активні рахунки й категорії обох типів (BR-13, BR-15). */
export interface TransactionFormOptions {
  accounts: TransactionAccountOption[];
  /** Варіанти категорій за типом операції: нещодавно використані групи — першими. */
  categories: Readonly<Record<IncomeExpenseType, CategoryOption[]>>;
  /** Рахунок за замовчуванням: останній використаний активний, інакше перший; без рахунків — `null`. */
  defaultAccountId: string | null;
}

/**
 * Впорядковує варіанти категорій (у порядку `toCategoryOptions`: батько, далі його підкатегорії)
 * за останнім використанням (DESIGN.md §6: «останні використані першими»). Групою рухається
 * батько разом з підкатегоріями; використання підкатегорії піднімає її батька. Групи без
 * використання лишаються в початковому порядку після використаних; порядок підкатегорій не
 * змінюється. `recentCategoryIds` — від найновішого; невідомі id ігноруються.
 */
export function orderCategoryOptionsByRecentUse(
  options: readonly CategoryOption[],
  recentCategoryIds: readonly string[],
): CategoryOption[] {
  const groupOf = new Map<string, string>();
  for (const option of options) groupOf.set(option.id, option.parentId ?? option.id);

  const rank = new Map<string, number>();
  for (const id of recentCategoryIds) {
    const group = groupOf.get(id);
    if (group !== undefined && !rank.has(group)) rank.set(group, rank.size);
  }

  const groups: { id: string; items: CategoryOption[] }[] = [];
  const byId = new Map<string, CategoryOption[]>();
  for (const option of options) {
    const group = option.parentId ?? option.id;
    let items = byId.get(group);
    if (!items) {
      items = [];
      byId.set(group, items);
      groups.push({ id: group, items });
    }
    items.push(option);
  }

  const used = groups
    .filter((group) => rank.has(group.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  const unused = groups.filter((group) => !rank.has(group.id));
  return [...used, ...unused].flatMap((group) => group.items);
}

/** Рахунок за замовчуванням: останній використаний, якщо він серед активних, інакше перший. */
export function pickDefaultAccountId(
  accounts: readonly { id: string }[],
  lastUsedAccountId: string | null,
): string | null {
  if (lastUsedAccountId && accounts.some((account) => account.id === lastUsedAccountId)) {
    return lastUsedAccountId;
  }
  return accounts[0]?.id ?? null;
}

/** Операція доходу чи витрати в тому вигляді, в якому її редагує форма (тип не змінюється). */
export interface EditableTransaction {
  id: string;
  type: IncomeExpenseType;
  amount: Kopecks;
  date: IsoDate;
  accountId: string;
  categoryId: string;
  description: string | null;
}

/**
 * Дані форми редагування доходу чи витрати (roadmap день 17, PRODUCT Q17): операція, варіанти
 * форми (лише активні, BR-15) і поточні рахунок чи категорія операції, якщо вони в архіві: їх
 * можна лишити, але обрати інший архівний елемент не можна. `null` — поточний елемент активний
 * (є серед варіантів).
 */
export interface IncomeExpenseEditData {
  transaction: EditableTransaction;
  options: TransactionFormOptions;
  archivedAccount: TransactionAccountOption | null;
  /** Архівна категорія або підкатегорія архівного батька — з назвою батька (PRODUCT Q16). */
  archivedCategory: CategoryOption | null;
}

/** Переказ у тому вигляді, в якому його редагує форма переказу (день 19; тип не змінюється). */
export interface EditableTransfer {
  id: string;
  type: "transfer";
  amount: Kopecks;
  date: IsoDate;
  /** Рахунок «звідки». */
  accountId: string;
  /** Рахунок «куди». */
  toAccountId: string;
  description: string | null;
}

/**
 * Дані форми редагування переказу (день 19, USER_FLOWS §4, PRODUCT Q17): поточний архівний
 * рахунок можна лишити лише в його ролі («звідки» чи «куди»); `null` — рахунок активний.
 */
export interface TransferEditData {
  transaction: EditableTransfer;
  options: TransactionFormOptions;
  archivedFromAccount: TransactionAccountOption | null;
  archivedToAccount: TransactionAccountOption | null;
}

/** Дані панелі редагування: вид форми визначає `transaction.type`. */
export type TransactionEditData = IncomeExpenseEditData | TransferEditData;

/**
 * Чи можна зберегти операцію з цим рахунком чи категорією (BR-15, PRODUCT Q17): активний елемент —
 * завжди; архівний — лише якщо це поточне значення операції, що редагується (у новій операції
 * поточного значення немає — `null`).
 */
export function isReferenceAllowed(
  reference: { id: string; archived: boolean },
  currentId: string | null,
): boolean {
  return !reference.archived || reference.id === currentId;
}

/**
 * Переказ на той самий рахунок заборонено (BR-14): рахунки «звідки» й «куди» мають бути різні.
 * Порівнюються uuid без урахування регістру — PostgreSQL вважає `A…` і `a…` тим самим значенням.
 */
export function isSameAccountTransfer(fromAccountId: string, toAccountId: string): boolean {
  return fromAccountId.toLowerCase() === toAccountId.toLowerCase();
}

/**
 * Рахунки переказу після вибору рахунку «звідки» у формі (день 19, BR-14): якщо він збігається з
 * уже вибраним «куди», «куди» скидається (`""`) — переказ на той самий рахунок не обрати.
 */
export function selectTransferFromAccount(
  current: { toAccountId: string },
  fromAccountId: string,
): { accountId: string; toAccountId: string } {
  const toAccountId =
    current.toAccountId !== "" && isSameAccountTransfer(fromAccountId, current.toAccountId)
      ? ""
      : current.toAccountId;
  return { accountId: fromAccountId, toAccountId };
}
