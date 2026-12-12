import { Plus, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  hasActiveFilters,
  listAccounts,
  listCategories,
  listTransactionHistory,
  parseHistorySearchParams,
  toHistoryAccountOptions,
  toHistoryCategoryOptions,
} from "@/modules/finance";
import { requireUser } from "@/shared/auth";
import { todayInKyiv } from "@/shared/dates";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { findItemByHref } from "@/shared/ui/nav-items";
import { NewOperationDrawer } from "@/shared/ui/new-operation-drawer";
import { PageHeader } from "@/shared/ui/page-header";
// UI модуля — напряму з файлів компонентів (index.ts модуля лишається без React).
import { FinanceTabs } from "@/modules/finance/components/finance-tabs";
import { HistoryFilterBar } from "@/modules/finance/components/history-filters";
import { HistorySummaryCards } from "@/modules/finance/components/history-summary";
import { NewTransactionPanel } from "@/modules/finance/components/new-transaction-panel";
import { TransactionHistory } from "@/modules/finance/components/transaction-history";

export const metadata: Metadata = { title: "Фінанси" };

/**
 * Операції — історія транзакцій (roadmap дні 16, 20; FIN-6, FIN-7): перша сторінка з сервера з
 * фільтрами з URL. Невалідні параметри URL ігноруються (`parseHistorySearchParams`).
 */
export default async function Page({ searchParams }: PageProps<"/finance">) {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації.
  await requireUser();
  const filters = parseHistorySearchParams(await searchParams);
  const [page, accounts, categories] = await Promise.all([
    listTransactionHistory({ filters }),
    listAccounts({ includeArchived: true }),
    listCategories({ includeArchived: true }),
  ]);
  const filtered = hasActiveFilters(filters);
  const today = todayInKyiv();
  const { icon } = findItemByHref("/finance");
  // Без операцій узагалі фільтри нічого не дадуть — лише порожній стан із дією.
  const showFilters = filtered || page.items.length > 0;
  return (
    <>
      <PageHeader title="Фінанси">
        <FinanceTabs active="/finance" />
      </PageHeader>
      <div className="mx-auto flex max-w-[1200px] stagger flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {showFilters ? (
          <div className="flex flex-col gap-3">
            <HistoryFilterBar
              filters={filters}
              accounts={toHistoryAccountOptions(accounts)}
              categories={{
                expense: toHistoryCategoryOptions(categories, "expense"),
                income: toHistoryCategoryOptions(categories, "income"),
              }}
              today={today}
            />
            {page.summary && page.items.length > 0 ? (
              <HistorySummaryCards summary={page.summary} type={filters.type} />
            ) : null}
          </div>
        ) : null}
        {page.items.length > 0 ? (
          <TransactionHistory initialPage={page} filters={filters} today={today} />
        ) : filtered ? (
          <EmptyState
            icon={SearchX}
            title="Нічого не знайдено"
            description="Немає операцій за цими фільтрами. Змініть їх або скиньте."
            action={
              <Button asChild variant="secondary" className="pressable font-bold">
                <Link href="/finance" scroll={false}>
                  Скинути фільтри
                </Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={icon}
            title="Ще немає операцій"
            description="Додайте першу витрату чи дохід — вони з'являться тут, згруповані за днями."
            action={
              <NewOperationDrawer
                trigger={
                  <Button type="button" className="pressable font-extrabold">
                    <Plus className="size-5" aria-hidden="true" />
                    Додати операцію
                  </Button>
                }
              >
                <NewTransactionPanel />
              </NewOperationDrawer>
            }
          />
        )}
      </div>
    </>
  );
}
