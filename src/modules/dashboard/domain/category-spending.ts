// Віджет «Витрати за категоріями» (DSH-4, DESIGN.md: кільце + топ-4; roadmap день 24) — чисті
// функції без I/O. Суми вже згорнуто до батьківських категорій у finance; тут — топ-N, «Інше»,
// відсотки й кольори. Відсотки — не гроші: цілі числа для підпису, сума рядків рівно 100.
import { assignCategoryColors, type MonthCategorySpending } from "@/modules/finance";
import type { DateRange } from "@/shared/dates";
import { sum, type Kopecks } from "@/shared/money";

/** Скільки категорій показувати окремо; решта — «Інше» (макет Main). */
export const TOP_CATEGORY_COUNT = 4;

/** Номер кольору палітри `--chart-1…7`, з нуля; 6 (`--chart-7`) — «Інше». */
export const OTHER_COLOR_INDEX = 6;

export interface CategorySpendingSlice {
  /** id категорії; `null` — «Інше» (кілька дрібних категорій). */
  categoryId: string | null;
  name: string;
  amount: Kopecks;
  archived: boolean;
  /** Ціла частка від усіх витрат місяця, 0–100; сума по всіх сегментах — рівно 100. */
  percent: number;
  /** Номер кольору 0–6 (`--chart-1…7`). */
  colorIndex: number;
}

export interface CategorySpendingWidget {
  month: DateRange;
  total: Kopecks;
  slices: CategorySpendingSlice[];
}

/**
 * Цілі відсотки методом найбільшого залишку: кожна частка округлюється вниз, решту пунктів
 * отримують частки з найбільшою дробовою частиною (за рівних — вища в списку). Сума — рівно 100.
 * Обчислення — у цілих числах: `amount × 100` безпечне для будь-яких сум у копійках застосунку.
 */
export function wholePercents(amounts: readonly Kopecks[]): number[] {
  const total = sum(amounts);
  if (total <= 0) return amounts.map(() => 0);
  const floors = amounts.map((amount) => Math.floor((amount * 100) / total));
  const remainders = amounts.map((amount) => (amount * 100) % total);
  let left = 100 - floors.reduce((acc, value) => acc + value, 0);
  const order = amounts
    .map((_, index) => index)
    .sort((a, b) => remainders[b] - remainders[a] || a - b);
  for (const index of order) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }
  return floors;
}

/**
 * Дані віджета: до `TOP_CATEGORY_COUNT` найбільших категорій окремо, решта — одним сегментом
 * «Інше». Якщо зайва лише одна категорія, вона показується сама (сегмент «Інше» з однієї
 * категорії нічого не пояснює). Кольори — закріплені за категоріями без збігів, «Інше» — сірий.
 */
export function toCategorySpendingWidget(
  spending: MonthCategorySpending,
  limit: number = TOP_CATEGORY_COUNT,
): CategorySpendingWidget {
  const { categories } = spending;
  const shown = categories.length <= limit + 1 ? categories : categories.slice(0, limit);
  const rest = categories.slice(shown.length);
  const colors = assignCategoryColors(shown.map((item) => item.categoryId));
  const slices: Omit<CategorySpendingSlice, "percent">[] = shown.map((item, index) => ({
    categoryId: item.categoryId,
    name: item.name,
    amount: item.amount,
    archived: item.archived,
    colorIndex: colors[index],
  }));
  if (rest.length > 0) {
    slices.push({
      categoryId: null,
      name: "Інше",
      amount: sum(rest.map((item) => item.amount)),
      archived: false,
      colorIndex: OTHER_COLOR_INDEX,
    });
  }
  const percents = wholePercents(slices.map((slice) => slice.amount));
  return {
    month: spending.month,
    total: spending.total,
    slices: slices.map((slice, index) => ({ ...slice, percent: percents[index] })),
  };
}

/** Підпис частки з нерозривними пробілами: «39 %»; ненульова сума, що округлилась до 0, — «< 1 %». */
export function formatSlicePercent(slice: Pick<CategorySpendingSlice, "percent" | "amount">) {
  return slice.percent === 0 && slice.amount > 0 ? "<\u00a01\u00a0%" : `${slice.percent}\u00a0%`;
}
