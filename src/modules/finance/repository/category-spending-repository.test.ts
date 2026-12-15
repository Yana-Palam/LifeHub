// Рядки SQL-агрегації витрат за категоріями → копійки (roadmap день 24; BR-13). SQL — у
// tests/integration/finance/category-spending.test.ts.
import { describe, expect, it } from "vitest";

import { toCategoryAmounts } from "./category-spending-repository";

describe("toCategoryAmounts", () => {
  it("суми з SUM → копійки; порожня сума — 0", () => {
    expect(
      toCategoryAmounts([
        { categoryId: "a", _sum: { amount: 123_45 } },
        { categoryId: "b", _sum: { amount: null } },
      ]),
    ).toEqual([
      { categoryId: "a", amount: 123_45 },
      { categoryId: "b", amount: 0 },
    ]);
  });

  it("витрата без категорії — помилка (BR-13), а не тиха втрата суми", () => {
    expect(() => toCategoryAmounts([{ categoryId: null, _sum: { amount: 1_00 } }])).toThrow(
      /BR-13/,
    );
  });

  it("дробова сума — помилка (гроші лише цілими копійками)", () => {
    expect(() => toCategoryAmounts([{ categoryId: "a", _sum: { amount: 1.5 } }])).toThrow();
  });
});
