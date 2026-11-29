import { describe, expect, it } from "vitest";

import { safeRedirectPath } from "./redirect-path";

describe("safeRedirectPath", () => {
  it.each([
    ["/finance", "/finance"],
    ["/finance/budgets?month=2026-11", "/finance/budgets?month=2026-11"],
    ["/", "/"],
  ])("внутрішній шлях %s лишається", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    ["https://evil.example"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["finance"],
    [""],
    ["/fin\nance"],
    ["/login"],
    ["/login?from=/x"],
  ])("небезпечне або зайве значення %j → /", (input) => {
    expect(safeRedirectPath(input)).toBe("/");
  });

  it.each([[undefined], [null], [["/a", "/b"]], [42]])("не рядок (%j) → /", (input) => {
    expect(safeRedirectPath(input)).toBe("/");
  });
});
