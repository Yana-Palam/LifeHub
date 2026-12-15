// Згортання витрат підкатегорій у батьківські (roadmap день 24, PRODUCT §10.2, BR-15).
import { describe, expect, it } from "vitest";

import { toKopecks } from "@/shared/money";

import { rollUpCategorySpending, type SpendingCategory } from "./category-spending";

const ARCHIVED = new Date("2026-03-01T10:00:00Z");

function category(
  id: string,
  name: string,
  parentId: string | null = null,
  archivedAt: Date | null = null,
): SpendingCategory {
  return { id, name, parentId, archivedAt };
}

const food = category("food", "Продукти");
const veg = category("veg", "Овочі", "food");
const meat = category("meat", "Мʼясо", "food");
const home = category("home", "Дім");
const cafe = category("cafe", "Кафе");
const CATEGORIES = [food, veg, meat, home, cafe];

const row = (categoryId: string, amount: number) => ({ categoryId, amount: toKopecks(amount) });

describe("rollUpCategorySpending", () => {
  it("без витрат — порожньо", () => {
    expect(rollUpCategorySpending([], CATEGORIES)).toEqual([]);
  });

  it("підкатегорії згортаються в батьківську разом з її власними витратами", () => {
    expect(
      rollUpCategorySpending([row("food", 100_00), row("veg", 20_50), row("meat", 1)], CATEGORIES),
    ).toEqual([{ categoryId: "food", name: "Продукти", amount: 120_51, archived: false }]);
  });

  it("батьківська без власних витрат — лише сума підкатегорій", () => {
    expect(rollUpCategorySpending([row("veg", 30_00), row("meat", 45_00)], CATEGORIES)).toEqual([
      { categoryId: "food", name: "Продукти", amount: 75_00, archived: false },
    ]);
  });

  it("порядок — за сумою спадно, за рівних — за назвою", () => {
    const result = rollUpCategorySpending(
      [row("home", 50_00), row("cafe", 50_00), row("veg", 80_00)],
      CATEGORIES,
    );
    expect(result.map((item) => [item.name, item.amount])).toEqual([
      ["Продукти", 80_00],
      ["Дім", 50_00],
      ["Кафе", 50_00],
    ]);
  });

  it("сума результату дорівнює сумі рядків (гроші не губляться)", () => {
    const rows = [row("food", 1), row("veg", 2), row("meat", 3), row("home", 4), row("cafe", 5)];
    const result = rollUpCategorySpending(rows, CATEGORIES);
    expect(result.reduce((total, item) => total + item.amount, 0)).toBe(15);
  });

  it("архівна батьківська з архівною підкатегорією — враховується з позначкою (BR-15)", () => {
    const old = category("old", "Старе", null, ARCHIVED);
    const oldSub = category("old-sub", "Старе-під", "old", ARCHIVED);
    expect(rollUpCategorySpending([row("old-sub", 10_00)], [...CATEGORIES, old, oldSub])).toEqual([
      { categoryId: "old", name: "Старе", amount: 10_00, archived: true },
    ]);
  });

  it("архівна підкатегорія активного батька згортається в активного батька", () => {
    const archivedSub = category("fish", "Риба", "food", ARCHIVED);
    expect(rollUpCategorySpending([row("fish", 5_00)], [...CATEGORIES, archivedSub])).toEqual([
      { categoryId: "food", name: "Продукти", amount: 5_00, archived: false },
    ]);
  });

  it("підкатегорія, чийого батька немає у вводі, рахується окремо", () => {
    const orphan = category("orphan", "Сирота", "missing");
    expect(rollUpCategorySpending([row("orphan", 7_00)], [orphan])).toEqual([
      { categoryId: "orphan", name: "Сирота", amount: 7_00, archived: false },
    ]);
  });

  it("нульові суми не повертаються", () => {
    expect(rollUpCategorySpending([row("home", 0)], CATEGORIES)).toEqual([]);
  });

  it("невідома категорія — помилка, а не тиха втрата суми", () => {
    expect(() => rollUpCategorySpending([row("ghost", 1_00)], CATEGORIES)).toThrow(/ghost/);
  });
});
