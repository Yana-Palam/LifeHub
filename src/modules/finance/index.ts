// Публічний API модуля finance (TECHNICAL_PLAN §3). Інші модулі імпортують finance лише звідси.
// День 8: стартові категорії і їхній сид. День 9: рахунки — типи, схеми, сервіс.
// Клієнтські компоненти імпортують схеми з "./schemas/account" напряму (без сервісів і Prisma).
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
  updateAccount,
} from "./services/accounts";
export {
  seedStarterCategories,
  type SeedStarterCategoriesResult,
} from "./services/seed-starter-categories";
