// Фінансовий огляд Dashboard (DSH-1, DSH-2; PRODUCT §10.2; roadmap день 23) — чисті функції без I/O.
// Показники похідні: обчислюються з балансів рахунків і підсумку місяця, не зберігаються.
import type { AccountWithBalance, MonthSummary } from "@/modules/finance";
import { sum, type Kopecks } from "@/shared/money";

/** Загальний баланс і кількість рахунків, з яких він складається. */
export interface AccountsTotal {
  total: Kopecks;
  count: number;
}

/** Дані hero-картки Dashboard: загальний баланс на сьогодні й доходи/витрати поточного місяця. */
export interface FinanceOverview extends AccountsTotal {
  /** Доходи й витрати календарного місяця за Києвом, без переказів (BR-2). */
  month: MonthSummary;
}

/**
 * Загальний баланс = сума балансів неархівних рахунків (PRODUCT §10.2). Архівні рахунки
 * пропускаються, навіть якщо їх передано; сума — лише цілими копійками (BR-8).
 */
export function summarizeAccounts(accounts: readonly AccountWithBalance[]): AccountsTotal {
  const active = accounts.filter((account) => account.archivedAt === null);
  return { total: sum(active.map((account) => account.balance)), count: active.length };
}

const PLURAL_RULES = new Intl.PluralRules("uk-UA");

/** «1 рахунок», «2 рахунки», «5 рахунків», «21 рахунок». */
export function formatAccountCount(count: number): string {
  const form = PLURAL_RULES.select(count);
  const word = form === "one" ? "рахунок" : form === "few" ? "рахунки" : "рахунків";
  return `${count} ${word}`;
}
