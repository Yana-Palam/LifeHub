import { Plus, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { getCategorySpendingWidget, getFinanceOverview } from "@/modules/dashboard";
import { requireUser } from "@/shared/auth";
import { formatWeekdayDate, todayInKyiv } from "@/shared/dates";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { NewOperationDrawer } from "@/shared/ui/new-operation-drawer";
import { PageHeader } from "@/shared/ui/page-header";
// UI модулів — напряму з файлів компонентів (index.ts модулів лишаються без React).
import { CategorySpendingCard } from "@/modules/dashboard/components/category-spending-card";
import { FinanceHero } from "@/modules/dashboard/components/finance-hero";
import { NewTransactionPanel } from "@/modules/finance/components/new-transaction-panel";

export const metadata: Metadata = { title: "Головна" };

/**
 * Dashboard v1 (roadmap день 23; DSH-1, DSH-2): загальний баланс, доходи й витрати поточного
 * місяця за Києвом і «+ Операція» — та сама панель «Нова операція», що й на `/finance`.
 * День 24 (DSH-4): витрати місяця за категоріями — кільце й легенда поруч із hero.
 */
export default async function HomePage() {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації.
  await requireUser();
  const today = todayInKyiv();
  const [overview, categories] = await Promise.all([
    getFinanceOverview({ today }),
    getCategorySpendingWidget({ today }),
  ]);
  // Без рахунків і без витрат місяця картку не показуємо (порожній стан — у hero); витрати
  // архівних рахунків — факт (BR-15), тож за наявності витрат картка є й без активних рахунків.
  const showCategories = overview.count > 0 || categories.total > 0;
  return (
    <>
      <PageHeader
        title="Головна"
        description={formatWeekdayDate(today)}
        actions={
          <NewOperationDrawer
            trigger={
              <Button type="button" className="pressable font-extrabold shadow-primary-glow">
                <Plus className="size-5" strokeWidth={2.5} aria-hidden="true" />
                Операція
              </Button>
            }
          >
            <NewTransactionPanel />
          </NewOperationDrawer>
        }
      />
      <div className="mx-auto grid max-w-[1200px] stagger gap-4 px-4 py-6 md:gap-6 md:px-8 md:py-8 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <FinanceHero overview={overview} />
        </div>
        {showCategories ? (
          <div className="min-w-0">
            <CategorySpendingCard widget={categories} />
          </div>
        ) : null}
        {overview.count === 0 ? (
          <div className="min-w-0 lg:col-span-2">
            <EmptyState
              icon={Wallet}
              title="Немає активних рахунків"
              description="Загальний баланс рахується з балансів рахунків. Додайте перший — готівку чи картку."
              action={
                <Button asChild variant="secondary" className="pressable font-bold">
                  <Link href="/finance/accounts">Додати рахунок</Link>
                </Button>
              }
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
