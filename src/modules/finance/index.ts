// Публічний API модуля finance (TECHNICAL_PLAN §3). Інші модулі імпортують finance лише звідси.
// День 8: стартові категорії і їхній сид. День 9: рахунки — типи, схеми, сервіс.
// День 11: категорії — типи, дерево й варіанти вибору, схеми, сервіс.
// День 13: баланс рахунку — формула (domain) і SQL-агрегація (сервіс балансів).
// День 15: дохід і витрата — типи, схема, ідемпотентне створення, варіанти форми.
// День 16: історія операцій — курсорна пагінація, групування за датою, підсумки днів.
// День 17: редагування (без зміни типу) і видалення операцій.
// День 18: переказ між рахунками — схема (BR-14) і ідемпотентне створення.
// День 19: зміна переказу (схема, сервіс) і дані його форми редагування.
// День 22: підсумки місяця — доходи й витрати без переказів (Dashboard, бюджети).
// День 24: витрати за категоріями місяця (підкатегорії згорнуто) і кольори категорій.
// Клієнтські компоненти імпортують схеми з "./schemas/account" напряму (без сервісів і Prisma).
// UI модуля (components/, день 10) сторінки в src/app імпортують напряму з файлів компонентів:
// index.ts лишається без React і Server Actions, бо його імпортують сид і integration-тести.
export {
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KINDS,
  ACCOUNT_NAME_MAX_LENGTH,
  type Account,
  type AccountKind,
  type AccountWithBalance,
} from "./domain/account";
export {
  accountBalanceDelta,
  computeAccountBalance,
  EMPTY_MOVEMENT_TOTALS,
  type AccountMovementTotals,
  type BalanceMovement,
} from "./domain/balance";
export {
  INCOME_EXPENSE_TYPES,
  isReferenceAllowed,
  isSameAccountTransfer,
  orderCategoryOptionsByRecentUse,
  pickDefaultAccountId,
  selectTransferFromAccount,
  TRANSACTION_DESCRIPTION_MAX_LENGTH,
  TRANSACTION_TYPE_LABELS,
  TRANSACTION_TYPES,
  type EditableTransaction,
  type EditableTransfer,
  type IncomeExpenseEditData,
  type IncomeExpenseType,
  type Transaction,
  type TransactionAccountOption,
  type TransactionEditData,
  type TransactionFormOptions,
  type TransactionType,
  type TransferEditData,
} from "./domain/transaction";
export {
  historyCategoryLabel,
  toHistoryAccountOptions,
  toHistoryCategoryOptions,
  type HistoryAccountOption,
  type HistoryCategoryOption,
} from "./domain/history-filter-options";
export {
  appendHistoryItems,
  encodeHistoryCursor,
  formatHistoryPeriod,
  groupHistoryByDate,
  hasActiveFilters,
  HISTORY_PAGE_SIZE,
  HISTORY_QUERY_MAX_LENGTH,
  HISTORY_SEARCH_PARAMS,
  historyFiltersToSearchParams,
  parseHistoryCursor,
  signedHistoryAmount,
  type HistoryCursor,
  type HistoryDayGroup,
  type HistoryFilters,
  type HistoryItem,
  type HistoryPage,
  type HistorySummary,
} from "./domain/transaction-history";
export {
  buildCategoryTree,
  CATEGORY_KIND_LABELS,
  CATEGORY_KIND_PLURAL_LABELS,
  CATEGORY_KINDS,
  CATEGORY_NAME_MAX_LENGTH,
  formatSubcategoryCount,
  groupCategoryOptions,
  toCategoryOptions,
  type Category,
  type CategoryKind,
  type CategoryNode,
  type CategoryOption,
  type CategoryOptionGroup,
} from "./domain/category";
export {
  countStarterCategories,
  STARTER_CATEGORIES,
  type StarterCategory,
  type StarterCategoryKind,
} from "./domain/starter-categories";
export {
  ACCOUNT_MESSAGES,
  accountIdSchema,
  accountInputSchema,
  type AccountFormValues,
  type AccountInput,
} from "./schemas/account";
export {
  CATEGORY_MESSAGES,
  categoryCreateSchema,
  categoryIdSchema,
  categoryRenameSchema,
  type CategoryCreateFormValues,
  type CategoryCreateInput,
  type CategoryRenameFormValues,
  type CategoryRenameInput,
} from "./schemas/category";
export {
  ACCOUNT_ERRORS,
  archiveAccount,
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  restoreAccount,
  updateAccount,
} from "./services/accounts";
export {
  getAccountBalances,
  listAccountsWithBalances,
  type BalanceOptions,
} from "./services/balances";
export {
  archiveCategory,
  CATEGORY_ERRORS,
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  listCategoryOptions,
  renameCategory,
  restoreCategory,
  restoreParentFirstMessage,
} from "./services/categories";
export {
  seedStarterCategories,
  type SeedStarterCategoriesResult,
} from "./services/seed-starter-categories";
export {
  TRANSACTION_MESSAGES,
  transactionCreateSchema,
  parseTransactionId,
  transactionIdSchema,
  transactionUpdateSchema,
  TRANSFER_MESSAGES,
  transferCreateSchema,
  transferUpdateSchema,
  type TransactionCreateFormValues,
  type TransactionCreateInput,
  type TransactionUpdateFormValues,
  type TransactionUpdateInput,
  type TransferCreateFormValues,
  type TransferCreateInput,
  type TransferUpdateFormValues,
  type TransferUpdateInput,
} from "./schemas/transaction";
export {
  createTransaction,
  createTransfer,
  deleteTransaction,
  getTransactionEditData,
  getTransactionFormOptions,
  TRANSACTION_ERRORS,
  updateTransaction,
  updateTransfer,
} from "./services/transactions";
export {
  HISTORY_MESSAGES,
  historyCursorSchema,
  historyFiltersSchema,
  parseHistorySearchParams,
} from "./schemas/transaction-history";
export { listTransactionHistory, type HistoryOptions } from "./services/transaction-history";
export { type MonthSummary } from "./domain/month-summary";
export { getMonthSummary, type MonthSummaryOptions } from "./services/month-summary";
export {
  rollUpCategorySpending,
  type CategoryAmount,
  type CategorySpending,
  type MonthCategorySpending,
  type SpendingCategory,
} from "./domain/category-spending";
export {
  assignCategoryColors,
  CATEGORY_COLOR_COUNT,
  categoryColorIndex,
} from "./domain/category-color";
export {
  getMonthCategorySpending,
  type MonthCategorySpendingOptions,
} from "./services/category-spending";
