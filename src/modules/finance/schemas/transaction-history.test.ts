import { describe, expect, it } from "vitest";

import { historyCursorSchema } from "./transaction-history";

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
