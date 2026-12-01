import { describe, expect, it } from "vitest";

import {
  countStarterCategories,
  STARTER_CATEGORIES,
  type StarterCategoryKind,
} from "./starter-categories";

const KINDS: readonly StarterCategoryKind[] = ["expense", "income"];

// Правила назви як у CHECK "Category_name_check". JS trim() суворіший за btrim() у БД
// (прибирає будь-які пробільні символи, не лише пробіл) — для стартового набору це на користь.
function isValidName(name: string): boolean {
  return name === name.trim() && name.length > 0 && name.length <= 100;
}

describe("STARTER_CATEGORIES", () => {
  it.each(KINDS)(
    "%s: назви валідні й унікальні серед сусідів (без урахування регістру)",
    (kind) => {
      const topNames = STARTER_CATEGORIES[kind].map((category) => category.name);
      expect(topNames.every(isValidName)).toBe(true);
      expect(new Set(topNames.map((name) => name.toLowerCase())).size).toBe(topNames.length);

      for (const category of STARTER_CATEGORIES[kind]) {
        const children = category.children ?? [];
        expect(children.every(isValidName)).toBe(true);
        expect(new Set(children.map((name) => name.toLowerCase())).size).toBe(children.length);
      }
    },
  );

  it.each(KINDS)("%s: є категорії й «Інше» — остання", (kind) => {
    const list = STARTER_CATEGORIES[kind];
    expect(list.length).toBeGreaterThan(0);
    expect(list.at(-1)?.name).toBe("Інше");
  });

  it("серед доходів є «Повернення» (PRODUCT §13 Q4)", () => {
    expect(STARTER_CATEGORIES.income.map((category) => category.name)).toContain("Повернення");
  });

  it("countStarterCategories рахує обидва рівні", () => {
    expect(
      countStarterCategories({
        expense: [{ name: "А", children: ["Б", "В"] }, { name: "Г" }],
        income: [{ name: "Д" }],
      }),
    ).toBe(5);
    expect(countStarterCategories()).toBe(52);
  });
});
