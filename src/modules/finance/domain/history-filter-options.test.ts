import { describe, expect, it } from "vitest";

import { toIsoDate } from "@/shared/dates";
import { toKopecks } from "@/shared/money";

import type { Account } from "./account";
import type { Category } from "./category";
import {
  historyCategoryLabel,
  toHistoryAccountOptions,
  toHistoryCategoryOptions,
} from "./history-filter-options";

const ARCHIVED = new Date("2026-12-01T10:00:00Z");

function account(id: string, archivedAt: Date | null = null): Account {
  return {
    id,
    name: `Рахунок ${id}`,
    kind: "bank",
    openingBalance: toKopecks(0),
    openingDate: toIsoDate("2026-01-01"),
    sortOrder: 0,
    archivedAt,
  };
}

function category(
  id: string,
  kind: Category["kind"],
  parentId: string | null = null,
  archivedAt: Date | null = null,
  sortOrder = 0,
): Category {
  return { id, name: id, kind, parentId, sortOrder, archivedAt };
}

describe("toHistoryAccountOptions", () => {
  it("активні в порядку вводу, потім архівні", () => {
    expect(
      toHistoryAccountOptions([account("a"), account("b", ARCHIVED), account("c")]).map(
        (option) => [option.id, option.archived],
      ),
    ).toEqual([
      ["a", false],
      ["c", false],
      ["b", true],
    ]);
  });
});

describe("toHistoryCategoryOptions", () => {
  const categories = [
    category("Продукти", "expense", null, null, 1),
    category("Кафе", "expense", "Продукти", null, 1),
    category("Ринок", "expense", "Продукти", ARCHIVED, 2),
    category("Старе", "expense", null, ARCHIVED, 0),
    category("Під старим", "expense", "Старе", null, 0),
    category("Зарплата", "income"),
  ];

  it("дерево типу: активні, потім архівні; підкатегорія архівного батька — архівна", () => {
    expect(
      toHistoryCategoryOptions(categories, "expense").map((option) => [
        historyCategoryLabel(option),
        option.archived,
      ]),
    ).toEqual([
      ["Продукти", false],
      ["Продукти › Кафе", false],
      ["Старе", true],
      ["Старе › Під старим", true],
      ["Продукти › Ринок", true],
    ]);
  });

  it("лише вказаний тип", () => {
    expect(toHistoryCategoryOptions(categories, "income")).toEqual([
      { id: "Зарплата", name: "Зарплата", kind: "income", parentName: null, archived: false },
    ]);
  });
});
