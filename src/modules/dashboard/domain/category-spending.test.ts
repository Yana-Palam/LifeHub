// Віджет витрат за категоріями (roadmap день 24): топ-4 + «Інше», відсотки (сума 100), кольори.
import { describe, expect, it } from "vitest";

import { categoryColorIndex, type MonthCategorySpending } from "@/modules/finance";
import { monthBounds, toIsoDate } from "@/shared/dates";
import { sum, toKopecks, type Kopecks } from "@/shared/money";

import {
  formatSlicePercent,
  OTHER_COLOR_INDEX,
  toCategorySpendingWidget,
  wholePercents,
} from "./category-spending";

const k = (values: number[]): Kopecks[] => values.map(toKopecks);

function spending(amounts: number[], archived: boolean[] = []): MonthCategorySpending {
  const categories = amounts.map((amount, index) => ({
    categoryId: `cat-${index}`,
    name: `Категорія ${index + 1}`,
    amount: toKopecks(amount),
    archived: archived[index] ?? false,
  }));
  return {
    month: monthBounds(toIsoDate("2026-04-15")),
    total: sum(categories.map((item) => item.amount)),
    categories,
  };
}

describe("wholePercents", () => {
  it("рівні частки — сума рівно 100, зайвий пункт отримує перша", () => {
    expect(wholePercents(k([1, 1, 1]))).toEqual([34, 33, 33]);
  });

  it("найбільший залишок отримує пункт", () => {
    // 39,6 / 20,4 / 40 → 39 / 20 / 40 = 99, пункт — 39,6.
    expect(wholePercents(k([396, 204, 400]))).toEqual([40, 20, 40]);
  });

  it("дрібна частка округлюється до 0, сума все одно 100", () => {
    const percents = wholePercents(k([10_000_00, 1]));
    expect(percents).toEqual([100, 0]);
  });

  it("порожньо або нуль — нулі", () => {
    expect(wholePercents([])).toEqual([]);
    expect(wholePercents(k([0, 0]))).toEqual([0, 0]);
  });

  it("великі суми — без втрати точності", () => {
    const percents = wholePercents(k([1_000_000_000, 1_000_000_000, 1_000_000_001]));
    expect(percents.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("toCategorySpendingWidget", () => {
  it("без витрат — без сегментів", () => {
    expect(toCategorySpendingWidget(spending([]))).toMatchObject({ total: 0, slices: [] });
  });

  it("до п'яти категорій — усі окремо, без «Інше»", () => {
    const widget = toCategorySpendingWidget(spending([50, 40, 30, 20, 10]));
    expect(widget.slices.map((slice) => slice.categoryId)).toEqual([
      "cat-0",
      "cat-1",
      "cat-2",
      "cat-3",
      "cat-4",
    ]);
  });

  it("понад п'ять — топ-4 і «Інше» з сумою решти", () => {
    const widget = toCategorySpendingWidget(spending([400, 200, 150, 100, 90, 60]));
    expect(widget.slices.map((slice) => [slice.categoryId, slice.name, slice.amount])).toEqual([
      ["cat-0", "Категорія 1", 400],
      ["cat-1", "Категорія 2", 200],
      ["cat-2", "Категорія 3", 150],
      ["cat-3", "Категорія 4", 100],
      [null, "Інше", 150],
    ]);
    expect(widget.slices.at(-1)?.colorIndex).toBe(OTHER_COLOR_INDEX);
    expect(widget.total).toBe(1000);
  });

  it("сума сегментів = total, сума відсотків = 100", () => {
    const widget = toCategorySpendingWidget(spending([333, 333, 334, 7, 5, 3, 1]));
    expect(sum(widget.slices.map((slice) => slice.amount))).toBe(widget.total);
    expect(widget.slices.reduce((acc, slice) => acc + slice.percent, 0)).toBe(100);
  });

  it("кольори категорій різні, перша — закріплений колір; «Інше» — свій", () => {
    const widget = toCategorySpendingWidget(spending([400, 200, 150, 100, 90, 60]));
    const colors = widget.slices.map((slice) => slice.colorIndex);
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors[0]).toBe(categoryColorIndex("cat-0"));
    expect(colors.slice(0, -1).every((index) => index < OTHER_COLOR_INDEX)).toBe(true);
  });

  it("позначка архіву передається", () => {
    const widget = toCategorySpendingWidget(spending([10, 5], [false, true]));
    expect(widget.slices.map((slice) => slice.archived)).toEqual([false, true]);
  });
});

describe("formatSlicePercent", () => {
  it("з нерозривним пробілом; дрібна ненульова частка — «< 1 %»", () => {
    expect(formatSlicePercent({ percent: 39, amount: toKopecks(1) })).toBe("39 %");
    expect(formatSlicePercent({ percent: 0, amount: toKopecks(1) })).toBe("< 1 %");
  });
});
