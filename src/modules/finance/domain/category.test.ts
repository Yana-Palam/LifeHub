import { describe, expect, it } from "vitest";

import {
  buildCategoryTree,
  formatSubcategoryCount,
  groupCategoryOptions,
  toCategoryOptions,
  type Category,
} from "./category";

const ARCHIVED = new Date("2026-12-01T10:00:00Z");

function category(
  id: string,
  name: string,
  overrides: Partial<Omit<Category, "id" | "name">> = {},
): Category {
  return {
    id,
    name,
    kind: "expense",
    parentId: null,
    sortOrder: 0,
    archivedAt: null,
    ...overrides,
  };
}

const transport = category("t", "Транспорт", { sortOrder: 1 });
const taxi = category("t1", "Таксі", { parentId: "t", sortOrder: 1 });
const fuel = category("t2", "Пальне", { parentId: "t", sortOrder: 0 });
const food = category("f", "Продукти", { sortOrder: 0 });
const salary = category("s", "Зарплата", { kind: "income" });
const bonus = category("s1", "Премії", { kind: "income", parentId: "s" });

describe("buildCategoryTree", () => {
  it("батьки й підкатегорії за sortOrder", () => {
    const tree = buildCategoryTree([taxi, transport, fuel, food]);
    expect(tree.map((node) => node.name)).toEqual(["Продукти", "Транспорт"]);
    expect(tree[1]?.children.map((child) => child.name)).toEqual(["Пальне", "Таксі"]);
    expect(tree[0]?.children).toEqual([]);
  });

  it("однаковий sortOrder — порядок вводу зберігається", () => {
    const a = category("a", "А");
    const b = category("b", "Б");
    expect(buildCategoryTree([b, a]).map((node) => node.id)).toEqual(["b", "a"]);
  });

  it("підкатегорія без батька у вводі не губиться — верхнім рівнем", () => {
    expect(buildCategoryTree([taxi]).map((node) => node.id)).toEqual(["t1"]);
  });

  it("порожній ввід — порожнє дерево", () => {
    expect(buildCategoryTree([])).toEqual([]);
  });
});

describe("toCategoryOptions", () => {
  const all = [food, transport, taxi, fuel, salary, bonus];

  it("лише заданий тип; батько, за ним його підкатегорії", () => {
    expect(toCategoryOptions(all, "expense")).toEqual([
      { id: "f", name: "Продукти", kind: "expense", parentId: null, parentName: null },
      { id: "t", name: "Транспорт", kind: "expense", parentId: null, parentName: null },
      { id: "t2", name: "Пальне", kind: "expense", parentId: "t", parentName: "Транспорт" },
      { id: "t1", name: "Таксі", kind: "expense", parentId: "t", parentName: "Транспорт" },
    ]);
    expect(toCategoryOptions(all, "income").map((option) => option.id)).toEqual(["s", "s1"]);
  });

  it("архівна категорія не пропонується (BR-15)", () => {
    const options = toCategoryOptions(
      [food, transport, { ...taxi, archivedAt: ARCHIVED }, fuel],
      "expense",
    );
    expect(options.map((option) => option.id)).toEqual(["f", "t", "t2"]);
  });

  it("активна підкатегорія архівного батька не пропонується", () => {
    const options = toCategoryOptions(
      [food, { ...transport, archivedAt: ARCHIVED }, taxi, fuel],
      "expense",
    );
    expect(options.map((option) => option.id)).toEqual(["f"]);
  });

  it("topLevelOnly — лише активні категорії верхнього рівня", () => {
    expect(
      toCategoryOptions(
        [food, transport, taxi, { ...food, id: "x", archivedAt: ARCHIVED }],
        "expense",
        {
          topLevelOnly: true,
        },
      ).map((option) => option.id),
    ).toEqual(["f", "t"]);
  });
});

describe("groupCategoryOptions", () => {
  it("батько — група, за ним його підкатегорії; без підкатегорій — порожня група", () => {
    const groups = groupCategoryOptions(
      toCategoryOptions([food, transport, taxi, fuel], "expense"),
    );
    expect(groups.map((group) => [group.parent.id, group.children.map((c) => c.id)])).toEqual([
      ["f", []],
      ["t", ["t2", "t1"]],
    ]);
  });

  it("підкатегорія без батька серед варіантів не показується", () => {
    expect(
      groupCategoryOptions([
        { id: "x", name: "Х", kind: "expense", parentId: "missing", parentName: "?" },
      ]),
    ).toEqual([]);
  });
});

describe("formatSubcategoryCount", () => {
  it.each([
    [1, "1 підкатегорія"],
    [2, "2 підкатегорії"],
    [4, "4 підкатегорії"],
    [5, "5 підкатегорій"],
    [11, "11 підкатегорій"],
    [12, "12 підкатегорій"],
    [21, "21 підкатегорія"],
    [22, "22 підкатегорії"],
  ])("%i → %s", (count, text) => {
    expect(formatSubcategoryCount(count)).toBe(text);
  });
});
