import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import { isForeignKeyViolation, isRecordNotFound, isUniqueViolation } from "./errors";

// Форма помилок — як їх повертає Prisma 7 з @prisma/adapter-pg (перевірено на гілці `test`).
function prismaError(code: string, constraint?: string, message = "Prisma error") {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: "7",
    meta: constraint
      ? { driverAdapterError: { cause: { constraint: { index: constraint } } } }
      : undefined,
  });
}

describe("isUniqueViolation", () => {
  it("P2002 з потрібним індексом", () => {
    const error = prismaError("P2002", "Account_name_active_key");
    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(error, "Account_name_active_key")).toBe(true);
    expect(isUniqueViolation(error, "Category_name_active_key")).toBe(false);
  });

  it("назва індексу з тексту повідомлення, якщо meta без деталей", () => {
    const error = prismaError(
      "P2002",
      undefined,
      "Unique constraint failed on the constraint: `Account_name_active_key`",
    );
    expect(isUniqueViolation(error, "Account_name_active_key")).toBe(true);
  });

  it("інші коди й не-Prisma помилки — ні", () => {
    expect(isUniqueViolation(prismaError("P2003"))).toBe(false);
    expect(isUniqueViolation(new Error("P2002"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

describe("isForeignKeyViolation", () => {
  it("P2003 (зокрема RESTRICT під час видалення)", () => {
    expect(isForeignKeyViolation(prismaError("P2003", "Category_parentId_fkey"))).toBe(true);
    expect(
      isForeignKeyViolation(prismaError("P2003", "Category_parentId_fkey"), "Other_fkey"),
    ).toBe(false);
    expect(isForeignKeyViolation(prismaError("P2002"))).toBe(false);
  });
});

describe("isRecordNotFound", () => {
  it("лише P2025", () => {
    expect(isRecordNotFound(prismaError("P2025"))).toBe(true);
    expect(isRecordNotFound(prismaError("P2002"))).toBe(false);
  });
});
