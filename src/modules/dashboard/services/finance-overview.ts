// Фінансовий огляд Dashboard (DSH-1, DSH-2; roadmap день 23). Модуль dashboard нічого не пише й
// читає фінанси лише через публічний API `finance` (TECHNICAL_PLAN §3.2–§3.3).
import { getMonthSummary, listAccountsWithBalances } from "@/modules/finance";
import { todayInKyiv, type IsoDate } from "@/shared/dates";

import { summarizeAccounts, type FinanceOverview } from "../domain/finance-overview";

export interface FinanceOverviewOptions {
  /** «Сьогодні» за Києвом; без нього — поточна дата. Один день для балансу й місяця. */
  today?: IsoDate;
}

/**
 * Загальний баланс неархівних рахунків на сьогодні (операції з майбутньою датою — у свій день,
 * Q14) і доходи/витрати поточного календарного місяця без переказів (BR-2; майбутні дати місяця
 * входять, Q11) — ті самі агрегації, що й сторінки рахунків та історії.
 */
export async function getFinanceOverview(
  options: FinanceOverviewOptions = {},
): Promise<FinanceOverview> {
  const today = options.today ?? todayInKyiv();
  const [accounts, month] = await Promise.all([
    // Без `includeArchived` — лише активні рахунки (PRODUCT §10.2).
    listAccountsWithBalances({ asOf: today }),
    getMonthSummary({ date: today }),
  ]);
  return { ...summarizeAccounts(accounts), month };
}
