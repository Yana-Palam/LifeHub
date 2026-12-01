// Стартовий набір категорій українською (FIN-5, TECHNICAL_PLAN §7.4): 2 рівні, окремо доходи й витрати.
// Порядок у масивах — порядок показу (sortOrder); «Інше» — останнє. Список погоджено в день 8.
// Окремої категорії «Подорожі» немає: витрати подорожі — звичайні категорії з tripId (BR-5).

export type StarterCategoryKind = "income" | "expense";

export interface StarterCategory {
  readonly name: string;
  /** Підкатегорії (другий рівень); третього рівня немає (Q8). */
  readonly children?: readonly string[];
}

export const STARTER_CATEGORIES: Readonly<Record<StarterCategoryKind, readonly StarterCategory[]>> =
  {
    expense: [
      { name: "Продукти" },
      { name: "Кафе і ресторани", children: ["Ресторани", "Кава і перекуси", "Доставка їжі"] },
      { name: "Житло", children: ["Оренда", "Ремонт і обслуговування", "Товари для дому"] },
      {
        name: "Комунальні послуги",
        children: ["Електроенергія", "Газ", "Водопостачання", "Опалення", "Інтернет і звʼязок"],
      },
      {
        name: "Транспорт",
        children: ["Громадський транспорт", "Таксі", "Пальне", "Обслуговування авто", "Паркування"],
      },
      { name: "Здоровʼя", children: ["Аптека", "Лікарі й аналізи", "Стоматологія"] },
      { name: "Одяг і взуття" },
      { name: "Краса і догляд", children: ["Перукарня", "Косметика"] },
      { name: "Розваги", children: ["Кіно й концерти", "Хобі", "Книги"] },
      { name: "Підписки і сервіси" },
      { name: "Освіта", children: ["Курси", "Книги"] },
      { name: "Подарунки і благодійність", children: ["Подарунки", "Благодійність"] },
      { name: "Податки і комісії" },
      { name: "Інше" },
    ],
    income: [
      { name: "Зарплата", children: ["Премії"] },
      { name: "Підробіток" },
      { name: "Відсотки і кешбек", children: ["Відсотки за депозитом", "Кешбек"] },
      { name: "Подарунки" },
      // PRODUCT §13 Q4: повернення коштів у MVP — дохід із цією категорією.
      { name: "Повернення" },
      { name: "Продаж речей" },
      { name: "Інше" },
    ],
  };

/** Кількість категорій (обох рівнів) у стартовому наборі. */
export function countStarterCategories(
  categories: Readonly<
    Record<StarterCategoryKind, readonly StarterCategory[]>
  > = STARTER_CATEGORIES,
): number {
  return Object.values(categories)
    .flat()
    .reduce((total, category) => total + 1 + (category.children?.length ?? 0), 0);
}
