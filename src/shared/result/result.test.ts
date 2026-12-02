import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  BusinessRuleError,
  ConflictError,
  FORM_ERROR_KEY,
  NotFoundError,
  ValidationError,
  fail,
  fieldErrorsFromZod,
  isDomainError,
  ok,
  parseOrThrow,
  runAction,
  toActionResult,
} from "./index";

describe("доменні помилки", () => {
  it("мають код, назву класу й повідомлення", () => {
    const errors = [
      new ValidationError({ name: ["Введіть назву"] }),
      new NotFoundError(),
      new ConflictError("Дубль"),
      new BusinessRuleError("BR-14", "Той самий рахунок"),
    ];
    expect(errors.map((error) => [error.code, error.name])).toEqual([
      ["validation", "ValidationError"],
      ["not_found", "NotFoundError"],
      ["conflict", "ConflictError"],
      ["business_rule", "BusinessRuleError"],
    ]);
    expect(errors.every((error) => error instanceof Error && isDomainError(error))).toBe(true);
    expect(errors[0].message).toBe("Перевірте правильність заповнення полів");
    expect(errors[1].message).toBe("Запис не знайдено");
  });

  it("звичайна помилка — не доменна", () => {
    expect(isDomainError(new Error("x"))).toBe(false);
    expect(isDomainError("x")).toBe(false);
  });
});

describe("ActionResult", () => {
  it("ok і fail", () => {
    expect(ok(5)).toEqual({ ok: true, data: 5 });
    expect(fail({ code: "not_found", message: "Немає" })).toEqual({
      ok: false,
      error: { code: "not_found", message: "Немає" },
    });
  });

  it("toActionResult переносить код, повідомлення, помилки полів і правило", () => {
    expect(toActionResult(new ValidationError({ name: ["Введіть назву"] }))).toEqual({
      ok: false,
      error: {
        code: "validation",
        message: "Перевірте правильність заповнення полів",
        fieldErrors: { name: ["Введіть назву"] },
      },
    });
    expect(toActionResult(new ConflictError("Лише архівувати", { rule: "BR-15" }))).toEqual({
      ok: false,
      error: { code: "conflict", message: "Лише архівувати", rule: "BR-15" },
    });
    expect(toActionResult(new NotFoundError("Рахунок не знайдено"))).toEqual({
      ok: false,
      error: { code: "not_found", message: "Рахунок не знайдено" },
    });
  });

  it("toActionResult прокидає недоменні помилки (error boundary, redirect)", () => {
    const error = new Error("connection refused");
    expect(() => toActionResult(error)).toThrow(error);
  });

  it("runAction: успіх, доменна помилка, інша помилка", async () => {
    await expect(runAction(async () => "готово")).resolves.toEqual({ ok: true, data: "готово" });
    await expect(
      runAction(async () => {
        throw new BusinessRuleError("BR-14", "Оберіть інший рахунок");
      }),
    ).resolves.toEqual({
      ok: false,
      error: { code: "business_rule", message: "Оберіть інший рахунок", rule: "BR-14" },
    });
    await expect(
      runAction(async () => {
        throw new TypeError("bug");
      }),
    ).rejects.toThrow("bug");
  });
});

describe("Zod → помилки полів", () => {
  const schema = z
    .object({
      name: z.string().min(1, "Введіть назву"),
      lines: z.array(z.object({ amount: z.number().positive("Сума має бути більшою за 0") })),
    })
    .refine((value) => value.name !== "x", "Помилка форми");

  it("ключ — шлях через крапку; без дублів повідомлень", () => {
    const parsed = schema.safeParse({ name: "", lines: [{ amount: 1 }, { amount: 0 }] });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrorsFromZod(parsed.error)).toEqual({
      name: ["Введіть назву"],
      "lines.1.amount": ["Сума має бути більшою за 0"],
    });
  });

  it("помилка рівня об'єкта — під ключем _form", () => {
    expect(() => parseOrThrow(schema, { name: "x", lines: [] })).toThrow(ValidationError);
    try {
      parseOrThrow(schema, { name: "x", lines: [] });
    } catch (error) {
      expect((error as ValidationError).fieldErrors).toEqual({
        [FORM_ERROR_KEY]: ["Помилка форми"],
      });
    }
  });

  it("parseOrThrow повертає розібрані дані", () => {
    expect(parseOrThrow(schema, { name: "a", lines: [] })).toEqual({ name: "a", lines: [] });
  });
});
