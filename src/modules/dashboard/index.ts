// Публічний API модуля dashboard (TECHNICAL_PLAN §3): збирання віджетів, лише читання з інших
// модулів через їхні index.ts. День 23: фінансовий огляд — загальний баланс і підсумок місяця.
// UI модуля (components/) сторінки в src/app імпортують напряму з файлів компонентів.
export {
  formatAccountCount,
  summarizeAccounts,
  type AccountsTotal,
  type FinanceOverview,
} from "./domain/finance-overview";
export { getFinanceOverview, type FinanceOverviewOptions } from "./services/finance-overview";
// День 24: витрати за категоріями поточного місяця (кільце + топ-4 + «Інше»).
export {
  formatSlicePercent,
  OTHER_COLOR_INDEX,
  TOP_CATEGORY_COUNT,
  toCategorySpendingWidget,
  wholePercents,
  type CategorySpendingSlice,
  type CategorySpendingWidget,
} from "./domain/category-spending";
export {
  getCategorySpendingWidget,
  type CategorySpendingOptions,
} from "./services/category-spending";
