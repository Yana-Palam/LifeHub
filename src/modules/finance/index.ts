// Публічний API модуля finance (TECHNICAL_PLAN §3). Інші модулі імпортують finance лише звідси.
// День 8: стартові категорії і їхній сид. День 9: рахунки — типи, схеми, сервіс.
// Клієнтські компоненти імпортують схеми з "./schemas/account" напряму (без сервісів і Prisma).
// UI модуля (components/, день 10) сторінки в src/app імпортують напряму з файлів компонентів:
// index.ts лишається без React і Server Actions, бо його імпортують сид і integration-тести.
export {
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KINDS,
  ACCOUNT_NAME_MAX_LENGTH,
  type Account,
  type AccountKind,
} from "./domain/account";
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
  seedStarterCategories,
  type SeedStarterCategoriesResult,
} from "./services/seed-starter-categories";
