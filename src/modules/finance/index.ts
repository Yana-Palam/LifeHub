// Публічний API модуля finance (TECHNICAL_PLAN §3). Інші модулі імпортують finance лише звідси.
// День 8: стартові категорії і їхній сид; сервіси рахунків і категорій — дні 9–11.
export {
  countStarterCategories,
  STARTER_CATEGORIES,
  type StarterCategory,
  type StarterCategoryKind,
} from "./domain/starter-categories";
export {
  seedStarterCategories,
  type SeedStarterCategoriesResult,
} from "./services/seed-starter-categories";
