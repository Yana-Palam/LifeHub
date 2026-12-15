// Витрати за категоріями на Dashboard (DSH-4; roadmap день 24). Лише читання фінансів через
// публічний API `finance` (TECHNICAL_PLAN §3.2–§3.3).
import { getMonthCategorySpending } from "@/modules/finance";
import { todayInKyiv, type IsoDate } from "@/shared/dates";

import { toCategorySpendingWidget, type CategorySpendingWidget } from "../domain/category-spending";

export interface CategorySpendingOptions {
  /** «Сьогодні» за Києвом; без нього — поточна дата. Той самий день, що й у hero-картки. */
  today?: IsoDate;
}

/**
 * Витрати поточного місяця за батьківськими категоріями (підкатегорії згорнуто, без переказів,
 * BR-2): топ-4 + «Інше», відсотки й кольори. Загальна сума дорівнює «Витратам» hero-картки.
 */
export async function getCategorySpendingWidget(
  options: CategorySpendingOptions = {},
): Promise<CategorySpendingWidget> {
  const spending = await getMonthCategorySpending({ date: options.today ?? todayInKyiv() });
  return toCategorySpendingWidget(spending);
}
