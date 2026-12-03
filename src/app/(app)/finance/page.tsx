import type { Metadata } from "next";

import { FinanceTabs } from "@/modules/finance/components/finance-tabs";
import { EmptyState } from "@/shared/ui/empty-state";
import { findItemByHref } from "@/shared/ui/nav-items";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Фінанси" };

/** Операції — заглушка до тижня 3; чипи ведуть до рахунків (день 10). */
export default function Page() {
  const { icon } = findItemByHref("/finance");
  return (
    <>
      <PageHeader title="Фінанси">
        <FinanceTabs active="/finance" />
      </PageHeader>
      <div className="mx-auto flex max-w-[1200px] stagger flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        <EmptyState
          icon={icon}
          title="Операції зʼявляться на тижні 3"
          description="Поки що тут порожньо: історія операцій ще в розробці. Рахунки вже можна додати."
        />
      </div>
    </>
  );
}
