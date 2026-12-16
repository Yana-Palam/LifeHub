import { inspect } from "node:util";

import { PrismaPg } from "@prisma/adapter-pg";
import { describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";

import { runAction } from "./action-result";
import { redactErrorDetails } from "./redact";

/** Порушення CHECK, як його повертає Prisma 7 з @prisma/adapter-pg. */
function checkViolation() {
  const cause = {
    kind: "postgres",
    originalCode: "23514",
    originalMessage: 'new row for relation "Transaction" violates check constraint',
    detail: "Failing row contains (…, 25050, Подарунок мамі, …).",
  };
  const error = new Error("Database error", { cause: new Error("pg", { cause }) });
  return Object.assign(error, { code: "P2039", meta: { driverAdapterError: { cause } } });
}

describe("redactErrorDetails", () => {
  it("прибирає значення рядка, лишає код і назву обмеження", () => {
    const text = inspect(redactErrorDetails(checkViolation()), { depth: 10 });
    expect(text).not.toContain("25050");
    expect(text).not.toContain("Подарунок");
    expect(text).toContain("23514");
    expect(text).toContain("violates check constraint");
  });

  it("прибирає аргументи запиту зі справжньої помилки валідації Prisma", async () => {
    // Валідація — до звернення до БД, тож з'єднання не потрібне.
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: "postgresql://localhost:1/none" }),
      errorFormat: "minimal",
    });
    const error: unknown = await client.transaction
      .create({ data: { amount: "25050", description: "Подарунок мамі" } as never })
      .catch((reason: unknown) => reason);
    // Якщо Prisma перестане друкувати аргументи, очищення стане зайвим.
    expect(inspect(error)).toContain("Подарунок мамі");
    const text = inspect(redactErrorDetails(error), { depth: 10 });
    expect(text).not.toContain("Подарунок");
    expect(text).not.toContain("25050");
    expect(text).toContain("prisma.transaction.create()");
    expect(text).toContain("Argument");
  });

  it("не падає на циклах, заморожених об'єктах і не-об'єктах", () => {
    const loop: { self?: unknown; detail: string } = { detail: "x" };
    loop.self = loop;
    expect(redactErrorDetails(loop).detail).toBe("[приховано]");
    expect(() => redactErrorDetails(Object.freeze({ detail: "x" }))).not.toThrow();
    expect(redactErrorDetails(null)).toBeNull();
    expect(redactErrorDetails("рядок")).toBe("рядок");
  });

  it("runAction прокидає той самий виняток уже очищеним", async () => {
    const error = checkViolation();
    await expect(runAction(() => Promise.reject(error))).rejects.toBe(error);
    expect(inspect(error, { depth: 10 })).not.toContain("25050");
  });
});
