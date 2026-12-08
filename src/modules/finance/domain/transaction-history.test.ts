import { describe, expect, it } from "vitest";

import { toIsoDate } from "@/shared/dates";
import { toKopecks } from "@/shared/money";

import {
  appendHistoryItems,
  encodeHistoryCursor,
  groupHistoryByDate,
  parseHistoryCursor,
  signedHistoryAmount,
  type HistoryItem,
} from "./transaction-history";

const ID = "0192f5b4-7a3c-7cc1-8f00-000000000001";

function item(id: string, date: string, overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id,
    type: "expense",
    amount: toKopecks(1000),
    date: toIsoDate(date),
    description: null,
    account: { id: "a", name: "Картка" },
    toAccount: null,
    category: { id: "c", name: "Продукти", parentId: null, parentName: null },
    ...overrides,
  };
}

describe("курсор історії", () => {
  it("кодується й розбирається назад", () => {
    const cursor = { date: toIsoDate("2026-12-08"), id: ID };
    const encoded = encodeHistoryCursor(cursor);
    expect(encoded).toBe(`2026-12-08_${ID}`);
    expect(parseHistoryCursor(encoded)).toEqual(cursor);
  });

  it.each([
    [""],
    ["2026-12-08"],
    [`2026-12-08_${ID}_x`],
    [`2026-02-30_${ID}`],
    [`08.12.2026_${ID}`],
    ["2026-12-08_not-a-uuid"],
    [`2026-12-08_${ID.toUpperCase()}`],
    [`2026-12-08_${ID}' OR 1=1`],
  ])("некоректний %j → null", (value) => {
    expect(parseHistoryCursor(value)).toBeNull();
  });
});

describe("groupHistoryByDate", () => {
  it("порожній список — без груп", () => {
    expect(groupHistoryByDate([])).toEqual([]);
  });

  it("сусідні операції однієї дати — одна група, порядок зберігається", () => {
    const items = [
      item("3", "2026-12-08"),
      item("2", "2026-12-08"),
      item("1", "2026-12-06"),
      item("0", "2026-11-30"),
    ];
    const groups = groupHistoryByDate(items);
    expect(groups.map((group) => [group.date, group.items.map((entry) => entry.id)])).toEqual([
      ["2026-12-08", ["3", "2"]],
      ["2026-12-06", ["1"]],
      ["2026-11-30", ["0"]],
    ]);
  });

  it("день, розірваний між сторінками, після злиття — одна група", () => {
    const first = [item("4", "2026-12-08"), item("3", "2026-12-07")];
    const second = [item("2", "2026-12-07"), item("1", "2026-12-05")];
    const groups = groupHistoryByDate(appendHistoryItems(first, second));
    expect(groups.map((group) => [group.date, group.items.length])).toEqual([
      ["2026-12-08", 1],
      ["2026-12-07", 2],
      ["2026-12-05", 1],
    ]);
  });
});

describe("appendHistoryItems", () => {
  it("пропускає вже показані id", () => {
    const current = [item("2", "2026-12-08"), item("1", "2026-12-07")];
    const merged = appendHistoryItems(current, [item("1", "2026-12-07"), item("0", "2026-12-06")]);
    expect(merged.map((entry) => entry.id)).toEqual(["2", "1", "0"]);
  });
});

describe("signedHistoryAmount", () => {
  it("витрата — від'ємна, дохід і переказ — додатні", () => {
    const amount = toKopecks(123_456);
    expect(signedHistoryAmount({ type: "expense", amount })).toBe(-123_456);
    expect(signedHistoryAmount({ type: "income", amount })).toBe(123_456);
    expect(signedHistoryAmount({ type: "transfer", amount })).toBe(123_456);
  });
});
