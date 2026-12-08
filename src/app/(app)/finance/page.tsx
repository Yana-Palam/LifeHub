import { Plus } from "lucide-react";
import type { Metadata } from "next";

import { listTransactionHistory } from "@/modules/finance";
import { requireUser } from "@/shared/auth";
import { todayInKyiv } from "@/shared/dates";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { findItemByHref } from "@/shared/ui/nav-items";
import { NewOperationDrawer } from "@/shared/ui/new-operation-drawer";
import { PageHeader } from "@/shared/ui/page-header";
// UI модуля — напряму з файлів компонентів (index.ts модуля лишається без React).
import { FinanceTabs } from "@/modules/finance/components/finance-tabs";
import { NewTransactionPanel } from "@/modules/finance/components/new-transaction-panel";
import { TransactionHistory } from "@/modules/finance/components/transaction-history";

export const metadata: Metadata = { title: "Фінанси" };

/** Операції — історія транзакцій (roadmap день 16, FIN-6): перша сторінка з сервера. */
export default async function Page() {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації.
  await requireUser();
  const page = await listTransactionHistory();
  const { icon } = findItemByHref("/finance");
  return (
    <>
      <PageHeader title="Фінанси">
        <FinanceTabs active="/finance" />
      </PageHeader>
      <div className="mx-auto flex max-w-[1200px] stagger flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {page.items.length > 0 ? (
          <TransactionHistory initialPage={page} today={todayInKyiv()} />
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
