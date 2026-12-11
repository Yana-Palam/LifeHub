import { describe, expect, it } from "vitest";

import type { CategoryOption } from "./category";
import {
  INCOME_EXPENSE_TYPES,
  isReferenceAllowed,
  isSameAccountTransfer,
  orderCategoryOptionsByRecentUse,
  pickDefaultAccountId,
  selectTransferFromAccount,
  TRANSACTION_TYPE_LABELS,
  TRANSACTION_TYPES,
} from "./transaction";

function option(id: string, parentId: string | null = null): CategoryOption {
  return { id, name: id, kind: "expense", parentId, parentName: parentId };
}

// Порядок `toCategoryOptions`: батько, далі його підкатегорії.
const OPTIONS: CategoryOption[] = [
  option("food"),
  option("food-cafe", "food"),
  option("food-shop", "food"),
  option("home"),
  option("fun"),
  option("fun-books", "fun"),
];

const ids = (options: readonly CategoryOption[]) => options.map((item) => item.id);

describe("типи транзакції", () => {
  it("дохід і витрата — підмножина типів, витрата перша; підписи українською", () => {
    expect(INCOME_EXPENSE_TYPES).toEqual(["expense", "income"]);
    expect(INCOME_EXPENSE_TYPES.every((type) => TRANSACTION_TYPES.includes(type))).toBe(true);
    expect(TRANSACTION_TYPE_LABELS).toEqual({
      expense: "Витрата",
      income: "Дохід",
      transfer: "Переказ",
    });
  });
});

describe("orderCategoryOptionsByRecentUse", () => {
  it("без використань — початковий порядок", () => {
    expect(ids(orderCategoryOptionsByRecentUse(OPTIONS, []))).toEqual(ids(OPTIONS));
  });

  it("використані групи — першими, від найновішої; решта — у початковому порядку", () => {
    expect(ids(orderCategoryOptionsByRecentUse(OPTIONS, ["home", "fun"]))).toEqual([
      "home",
      "fun",
      "fun-books",
      "food",
      "food-cafe",
      "food-shop",
    ]);
  });

  it("підкатегорія піднімає батька; порядок підкатегорій не змінюється", () => {
    expect(ids(orderCategoryOptionsByRecentUse(OPTIONS, ["fun-books", "food-shop"]))).toEqual([
      "fun",
      "fun-books",
      "food",
      "food-cafe",
      "food-shop",
      "home",
    ]);
  });

  it("повтори й невідомі id (архівні, інший тип) ігноруються; вхід не змінюється", () => {
    const copy = [...OPTIONS];
    expect(
      ids(orderCategoryOptionsByRecentUse(OPTIONS, ["gone", "home", "home", "food-cafe"])),
    ).toEqual(["home", "food", "food-cafe", "food-shop", "fun", "fun-books"]);
    expect(OPTIONS).toEqual(copy);
  });

  it("порожній список", () => {
    expect(orderCategoryOptionsByRecentUse([], ["x"])).toEqual([]);
  });
});

describe("pickDefaultAccountId", () => {
  const accounts = [{ id: "a" }, { id: "b" }];

  it("останній використаний, якщо він активний", () => {
    expect(pickDefaultAccountId(accounts, "b")).toBe("b");
  });

  it("інакше — перший активний (архівний чи невідомий останній, або операцій ще немає)", () => {
    expect(pickDefaultAccountId(accounts, "archived")).toBe("a");
    expect(pickDefaultAccountId(accounts, null)).toBe("a");
  });

  it("без рахунків — null", () => {
    expect(pickDefaultAccountId([], "a")).toBeNull();
  });
});

describe("isReferenceAllowed (BR-15, PRODUCT Q17)", () => {
  it("активний елемент — завжди", () => {
    expect(isReferenceAllowed({ id: "a", archived: false }, null)).toBe(true);
    expect(isReferenceAllowed({ id: "a", archived: false }, "b")).toBe(true);
  });

  it("архівний — лише поточне значення операції, що редагується", () => {
    expect(isReferenceAllowed({ id: "a", archived: true }, "a")).toBe(true);
    expect(isReferenceAllowed({ id: "a", archived: true }, "b")).toBe(false);
  });

  it("нова операція (поточного значення немає) — архівний не можна", () => {
    expect(isReferenceAllowed({ id: "a", archived: true }, null)).toBe(false);
  });
});

describe("isSameAccountTransfer (BR-14)", () => {
  const A = "0192f5b4-7a3c-7cc1-8f00-00000000000a";
  const B = "0192f5b4-7a3c-7cc1-8f00-00000000000b";

  it("той самий рахунок — true", () => {
    expect(isSameAccountTransfer(A, A)).toBe(true);
  });

  it("той самий uuid у різному регістрі — теж той самий рахунок", () => {
    expect(isSameAccountTransfer(A, A.toUpperCase())).toBe(true);
  });

  it("різні рахунки — false", () => {
    expect(isSameAccountTransfer(A, B)).toBe(false);
  });
});

describe("selectTransferFromAccount (день 19, BR-14)", () => {
  const A = "0192f5b4-7a3c-7cc1-8f00-00000000000a";
  const B = "0192f5b4-7a3c-7cc1-8f00-00000000000b";

  it("інший рахунок «звідки» — «куди» лишається", () => {
    expect(selectTransferFromAccount({ toAccountId: B }, A)).toEqual({
      accountId: A,
      toAccountId: B,
    });
  });

  it("«звідки» = вибраний «куди» — «куди» скидається", () => {
    expect(selectTransferFromAccount({ toAccountId: A }, A)).toEqual({
      accountId: A,
      toAccountId: "",
    });
    expect(selectTransferFromAccount({ toAccountId: A.toUpperCase() }, A).toAccountId).toBe("");
  });

  it("«куди» ще не вибрано — лишається порожнім", () => {
    expect(selectTransferFromAccount({ toAccountId: "" }, A)).toEqual({
      accountId: A,
      toAccountId: "",
    });
  });
});
