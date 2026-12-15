// Віджет витрат за категоріями (roadmap день 24): сервіс бере місяць «сьогодні» (передане або за
// Києвом) і складає топ-4 + «Інше». Фінанси замінено моком (SQL — tests/integration/finance).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { monthBounds, toIsoDate } from "@/shared/dates";
import { toKopecks } from "@/shared/money";

const mocks = vi.hoisted(() => ({
  getMonthCategorySpending: vi.fn(),
  todayInKyiv: vi.fn(),
}));

vi.mock("@/modules/finance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/finance")>()),
  getMonthCategorySpending: mocks.getMonthCategorySpending,
}));
vi.mock("@/shared/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/dates")>()),
  todayInKyiv: mocks.todayInKyiv,
}));

const { getCategorySpendingWidget } = await import("./category-spending");

const TODAY = toIsoDate("2026-04-15");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getMonthCategorySpending.mockResolvedValue({
    month: monthBounds(TODAY),
    total: toKopecks(300_00),
    categories: [
      { categoryId: "a", name: "Продукти", amount: toKopecks(200_00), archived: false },
      { categoryId: "b", name: "Кафе", amount: toKopecks(100_00), archived: false },
    ],
  });
});

describe("getCategorySpendingWidget", () => {
  it("передає «сьогодні» в агрегацію і повертає сегменти з відсотками", async () => {
    const widget = await getCategorySpendingWidget({ today: TODAY });
    expect(mocks.getMonthCategorySpending).toHaveBeenCalledWith({ date: TODAY });
    expect(mocks.todayInKyiv).not.toHaveBeenCalled();
    expect(widget.total).toBe(300_00);
    expect(widget.slices.map((slice) => [slice.name, slice.percent])).toEqual([
      ["Продукти", 67],
      ["Кафе", 33],
    ]);
  });

  it("без дати — сьогодні за Києвом", async () => {
    mocks.todayInKyiv.mockReturnValue(TODAY);
    await getCategorySpendingWidget();
    expect(mocks.getMonthCategorySpending).toHaveBeenCalledWith({ date: TODAY });
  });
});
