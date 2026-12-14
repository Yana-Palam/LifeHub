import { ArrowDownLeft, ArrowUpRight, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { historyFiltersToSearchParams, type IncomeExpenseType } from "@/modules/finance";
import { formatMonthName } from "@/shared/dates";
import { formatUah, negate, type Kopecks } from "@/shared/money";

import { formatAccountCount, type FinanceOverview } from "../domain/finance-overview";

/** Історія операцій за місяць (і тип) — ті самі агрегації, що й тут: суми можна звірити. */
function historyHref(month: FinanceOverview["month"]["month"], type?: IncomeExpenseType): string {
  const params = historyFiltersToSearchParams({ from: month.start, to: month.end, type });
  return `/finance?${params.toString()}`;
}

/** Плитка доходів чи витрат місяця на hero-картці; веде в історію з тим самим фільтром. */
function MonthTile({
  kind,
  amount,
  monthName,
  href,
}: {
  kind: IncomeExpenseType;
  amount: Kopecks;
  monthName: string;
  href: string;
}) {
  const income = kind === "income";
  const Icon: LucideIcon = income ? ArrowDownLeft : ArrowUpRight;
  // Сума не обрізається «…»: на вузьких екранах — менший шрифт (6-значні суми на 375 px).
  // Знак — сигнал напрямку, бо колір на градієнті однаковий (DESIGN.md §1); нуль — без знака.
  const text =
    amount > 0 ? (income ? `+${formatUah(amount)}` : formatUah(negate(amount))) : formatUah(amount);
  return (
    <Link
      href={href}
      className="flex min-w-0 pressable flex-col gap-0.5 rounded-2xl bg-hero-foreground/15 px-3 py-2.5 hover:bg-hero-foreground/20 focus-visible:ring-[3px] focus-visible:ring-hero-foreground/60 focus-visible:outline-none"
    >
      <span className="flex items-center gap-1 text-xs/4 font-semibold text-hero-muted">
        <Icon className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <span className="truncate">
          {income ? "Доходи" : "Витрати"} · {monthName}
        </span>
      </span>
      <span
        data-testid={`dashboard-month-${kind}`}
        className="text-[15px]/5 font-extrabold break-words tabular-nums min-[400px]:text-[17px]/6"
      >
        {text}
      </span>
    </Link>
  );
}

/**
 * Hero-картка Dashboard (макет Main; DSH-1, DSH-2; roadmap день 23): загальний баланс
 * неархівних рахунків на сьогодні й доходи/витрати поточного місяця без переказів (BR-2).
 * Градієнт — лише на цій головній картці екрана (DESIGN.md §2.3).
 */
export function FinanceHero({ overview }: { overview: FinanceOverview }) {
  const { total, count, month } = overview;
  const monthName = formatMonthName(month.month.start);
  return (
    <section
      aria-labelledby="dashboard-balance-title"
      className="flex min-w-0 flex-col gap-4 rounded-[24px] bg-(image:--hero) p-5 text-hero-foreground md:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="dashboard-balance-title" className="text-sm font-semibold text-hero-muted">
          Загальний баланс
        </h2>
        <span className="shrink-0 rounded-full bg-hero-foreground/20 px-2.5 py-1 text-xs/4 font-bold">
          {formatAccountCount(count)}
        </span>
      </div>
      <p
        data-testid="dashboard-total-balance"
        className="text-[36px]/[42px] font-extrabold tracking-tight break-words tabular-nums min-[400px]:text-[40px]/[44px] md:text-[44px]/[48px]"
      >
        {formatUah(total)}
      </p>
      <div className="grid grid-cols-2 gap-2 md:gap-3">
        <MonthTile
          kind="income"
          amount={month.income}
          monthName={monthName}
          href={historyHref(month.month, "income")}
        />
        <MonthTile
          kind="expense"
          amount={month.expense}
          monthName={monthName}
          href={historyHref(month.month, "expense")}
        />
      </div>
      <Link
        href={historyHref(month.month)}
        className="-my-1 flex min-h-11 items-center gap-1 self-start rounded-lg text-sm font-bold text-hero-muted hover:text-hero-foreground focus-visible:ring-[3px] focus-visible:ring-hero-foreground/60 focus-visible:outline-none"
      >
        Операції за {monthName}
        <ChevronRight className="size-4" strokeWidth={2.5} aria-hidden="true" />
      </Link>
    </section>
  );
}
