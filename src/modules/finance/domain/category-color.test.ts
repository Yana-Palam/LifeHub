// Кольори категорій (DESIGN.md §2.4; roadmap день 24): закріплені за id, без збігів на діаграмі.
import { describe, expect, it } from "vitest";

import { assignCategoryColors, CATEGORY_COLOR_COUNT, categoryColorIndex } from "./category-color";

/** Перший id з `prefix`, якому закріплено колір `index`. */
function idWithColor(index: number, prefix: string): string {
  for (let n = 0; ; n += 1) {
    const id = `${prefix}-${n}`;
    if (categoryColorIndex(id) === index) return id;
  }
}

describe("categoryColorIndex", () => {
  it("стабільний і в межах палітри", () => {
    const id = "0193a6d2-7c1e-7000-8000-000000000001";
    expect(categoryColorIndex(id)).toBe(categoryColorIndex(id));
    for (let n = 0; n < 50; n += 1) {
      const index = categoryColorIndex(`id-${n}`);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(CATEGORY_COLOR_COUNT);
    }
  });
});

describe("assignCategoryColors", () => {
  it("без збігів — закріплені кольори", () => {
    const ids = [idWithColor(0, "a"), idWithColor(3, "b"), idWithColor(5, "c")];
    expect(assignCategoryColors(ids)).toEqual([0, 3, 5]);
  });

  it("збіг — наступний вільний колір, перша категорія свій зберігає", () => {
    const ids = [
      idWithColor(2, "a"),
      idWithColor(2, "b"),
      idWithColor(2, "c"),
      idWithColor(3, "d"),
    ];
    expect(assignCategoryColors(ids)).toEqual([2, 3, 4, 5]);
  });

  it("з кінця палітри переходить на початок", () => {
    expect(assignCategoryColors([idWithColor(5, "a"), idWithColor(5, "b")])).toEqual([5, 0]);
  });

  it("до шести категорій кольори завжди різні", () => {
    const ids = Array.from({ length: CATEGORY_COLOR_COUNT }, (_, n) => idWithColor(1, `x${n}`));
    expect(new Set(assignCategoryColors(ids)).size).toBe(CATEGORY_COLOR_COUNT);
  });

  it("понад шість — повтори закріпленого кольору, без зациклення", () => {
    const ids = Array.from({ length: 8 }, (_, n) => idWithColor(n % 6, `y${n}`));
    expect(assignCategoryColors(ids)).toHaveLength(8);
  });
});
