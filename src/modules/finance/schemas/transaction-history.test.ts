import { describe, expect, it } from "vitest";

import { toIsoDate } from "@/shared/dates";

import { historyFiltersToSearchParams, type HistoryFilters } from "../domain/transaction-history";
import {
  historyCursorSchema,
  historyFiltersSchema,
  parseHistorySearchParams,
} from "./transaction-history";

const ID = "0192f5b4-7a3c-7cc1-8f00-000000000001";

describe("historyCursorSchema", () => {
  it("приймає коректний курсор", () => {
    expect(historyCursorSchema.parse(`2026-12-08_${ID}`)).toEqual({ date: "2026-12-08", id: ID });
  });

  it.each([[undefined], [42], [""], ["2026-12-08"], [`2026-13-01_${ID}`], ["x".repeat(100)]])(
    "відхиляє %j",
    (value) => {
      expect(historyCursorSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("parseHistorySearchParams", () => {
  it("без параметрів — без фільтрів", () => {
    expect(parseHistorySearchParams({})).toEqual({});
  });

  it("усі фільтри разом", () => {
    expect(
      parseHistorySearchParams({
        from: "2026-11-01",
        to: "2026-11-30",
        account: ID,
        category: ID.toUpperCase(),
        type: "expense",
        q: "  Кава  ",
      }),
    ).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      accountId: ID,
      categoryId: ID,
      type: "expense",
      query: "Кава",
    });
  });

  it("невалідні параметри ігноруються, валідні лишаються", () => {
    expect(
      parseHistorySearchParams({
        from: "2026-02-30",
        to: "вчора",
        account: "not-a-uuid",
        category: "",
        type: "refund",
        q: "x".repeat(101),
        extra: "1",
      }),
    ).toEqual({});
    expect(parseHistorySearchParams({ type: "transfer", account: "42" })).toEqual({
      type: "transfer",
    });
  });

  it("порожній або з самих пробілів пошук — без пошуку", () => {
    expect(parseHistorySearchParams({ q: "   " })).toEqual({});
  });

  it("повторений параметр — береться перший", () => {
    expect(parseHistorySearchParams({ type: ["income", "expense"] })).toEqual({ type: "income" });
  });

  it("початок пізніше кінця — період ігнорується, решта лишається", () => {
    expect(
      parseHistorySearchParams({ from: "2026-12-01", to: "2026-11-01", type: "income" }),
    ).toEqual({ type: "income" });
  });

  it("лише початок або лише кінець періоду", () => {
    expect(parseHistorySearchParams({ from: "2026-12-01" })).toEqual({ from: "2026-12-01" });
    expect(parseHistorySearchParams({ to: "2026-12-01" })).toEqual({ to: "2026-12-01" });
  });

  it("перетворення в URL і назад зберігає фільтри", () => {
    const filters: HistoryFilters = {
      from: toIsoDate("2026-11-01"),
      to: toIsoDate("2026-11-30"),
      accountId: ID,
      type: "transfer",
      query: "п'ять & 100%",
    };
    const params = Object.fromEntries(historyFiltersToSearchParams(filters));
    expect(parseHistorySearchParams(params)).toEqual(filters);
  });
});

describe("historyFiltersSchema", () => {
  it("приймає порожні й повні фільтри", () => {
    expect(historyFiltersSchema.parse({})).toEqual({});
    expect(
      historyFiltersSchema.parse({ from: "2026-11-01", to: "2026-11-01", query: " Кава " }),
    ).toEqual({ from: "2026-11-01", to: "2026-11-01", query: "Кава" });
  });

  it("порожній пошук прибирається", () => {
    expect(historyFiltersSchema.parse({ query: "  " })).toEqual({});
  });

  it.each([
    [null],
    ["?type=income"],
    [{ type: "refund" }],
    [{ accountId: "1" }],
    [{ from: "2026-13-01" }],
    [{ from: "2026-12-02", to: "2026-12-01" }],
    [{ query: "x".repeat(101) }],
    [{ unknown: 1 }],
  ])("відхиляє %j", (value) => {
    const result = historyFiltersSchema.safeParse(value);
    expect(result.success).toBe(false);
  });
});
