import { ChevronRight, PieChart as PieChartIcon } from "lucide-react";
import Link from "next/link";

import { historyFiltersToSearchParams } from "@/modules/finance";
import { formatMonthName } from "@/shared/dates";
import { formatUah } from "@/shared/money";

import {
  formatSlicePercent,
  type CategorySpendingSlice,
  type CategorySpendingWidget,
} from "../domain/category-spending";
import { CategoryDonut } from "./category-donut";

// Класи крапок легенди: статичні рядки, щоб Tailwind їх згенерував (індекс 6 — «Інше»).
const DOT_CLASSES = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
  "bg-chart-6",
  "bg-chart-7",
] as const;

/** Історія витрат за місяць (і категорію з підкатегоріями) — ті самі суми, що й тут. */
function historyHref(month: CategorySpendingWidget["month"], categoryId?: string): string {
  const params = historyFiltersToSearchParams({
    from: month.start,
    to: month.end,
    type: "expense",
    categoryId,
  });
  return `/finance?${params.toString()}`;
}

function LegendRow({
  slice,
  month,
}: {
  slice: CategorySpendingSlice;
  month: CategorySpendingWidget["month"];
}) {
  // Приховані роздільники: читач екрана чує «Продукти, в архіві, 39 %, 1 234,56 ₴», а не злиті блоки.
  const separator = <span className="sr-only">, </span>;
  const content = (
    <>
      <span
        className={`size-2.5 shrink-0 rounded-full ${DOT_CLASSES[slice.colorIndex]}`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{slice.name}</span>
        {slice.archived ? (
          <>
            {separator}
            <span className="block text-xs/4 font-semibold text-muted-foreground">в архіві</span>
          </>
        ) : null}
      </span>
      {separator}
      <span className="shrink-0 text-right tabular-nums">
        <span className="block">{formatSlicePercent(slice)}</span>
        {separator}
        <span className="block text-xs/4 font-semibold text-muted-foreground">
          {formatUah(slice.amount)}
        </span>
      </span>
    </>
  );
  const rowClass = "flex min-h-11 items-center gap-2 rounded-lg px-1 -mx-1";
  return (
    <li data-testid="dashboard-category-row">
      {slice.categoryId === null ? (
        <div className={rowClass}>{content}</div>
      ) : (
        <Link
          href={historyHref(month, slice.categoryId)}
          className={`${rowClass} hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none`}
        >
          {content}
        </Link>
      )}
    </li>
  );
}

/**
 * Витрати поточного місяця за категоріями (макет Main; DSH-4; roadmap день 24): кільце й легенда
 * «назва · відсоток · сума» — топ-4 батьківських категорії (з підкатегоріями) і «Інше». Сума
 * сегментів дорівнює «Витратам» hero-картки; рядок категорії веде в історію з її фільтром.
 */
export function CategorySpendingCard({ widget }: { widget: CategorySpendingWidget }) {
  const monthName = formatMonthName(widget.month.start);
  return (
    <section
      aria-labelledby="dashboard-categories-title"
      className="@container flex h-full min-w-0 flex-col gap-3 rounded-card bg-card p-4 text-card-foreground shadow-card md:p-5 dark:border"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="dashboard-categories-title" className="text-base font-bold">
          Витрати за категоріями
        </h2>
        <span className="shrink-0 text-xs/4 font-semibold text-muted-foreground">{monthName}</span>
      </div>
      {widget.slices.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-4 text-center">
          <PieChartIcon
            className="size-8 text-muted-foreground"
            strokeWidth={2}
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-muted-foreground">
            Цього місяця витрат ще немає
          </p>
        </div>
      ) : (
        <>
          {/* Вузька картка (третя колонка desktop) — кільце над легендою, ширша — поруч (макет Main). */}
          <div className="flex flex-col items-center gap-4 @[18rem]:flex-row">
            <CategoryDonut
              segments={widget.slices.map((slice) => ({
                key: slice.categoryId ?? "other",
                amount: slice.amount,
                colorIndex: slice.colorIndex,
              }))}
            />
            <ul
              aria-label={`Витрати за ${monthName} за категоріями`}
              className="flex w-full min-w-0 flex-1 flex-col text-[13px]/5 font-semibold"
            >
              {widget.slices.map((slice) => (
                <LegendRow key={slice.categoryId ?? "other"} slice={slice} month={widget.month} />
              ))}
            </ul>
          </div>
          <Link
            href={historyHref(widget.month)}
            className="-my-1 flex min-h-11 items-center gap-1 self-start rounded-lg text-sm font-bold text-primary hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Усі витрати · <span className="tabular-nums">{formatUah(widget.total)}</span>
            <ChevronRight className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </Link>
        </>
      )}
    </section>
  );
}
