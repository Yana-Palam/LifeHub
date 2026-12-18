import { describe, expect, it } from "vitest";

import { fieldErrorsFromZod } from "@/shared/result";

import {
  CATEGORY_MESSAGES,
  categoryCreateSchema,
  categoryIdSchema,
  categoryRenameSchema,
} from "./category";

const PARENT_ID = "0192f5b4-7a3c-7cc1-8f00-000000000001";

function errorsFor(input: unknown) {
  const parsed = categoryCreateSchema.safeParse(input);
  if (parsed.success) throw new Error("Очікувалась помилка валідації");
  return fieldErrorsFromZod(parsed.error);
}

describe("categoryCreateSchema", () => {
  it("категорія верхнього рівня: порожній батько → null, назва обрізана", () => {
    expect(categoryCreateSchema.parse({ name: "  Спорт ", kind: "expense", parentId: "" })).toEqual(
      { name: "Спорт", kind: "expense", parentId: null },
    );
  });

  it.each([undefined, null, "   "])("батько %j — верхній рівень", (parentId) => {
    expect(categoryCreateSchema.parse({ name: "Спорт", kind: "income", parentId }).parentId).toBe(
      null,
    );
  });

  it.each(["Здоровʼя", "Здоров'я", "Здоров’я"])(
    "апостроф у назві «%s» → канонічний ʼ (PRODUCT Q15)",
    (name) => {
      expect(categoryCreateSchema.parse({ name, kind: "expense", parentId: "" }).name).toBe(
        "Здоровʼя",
      );
    },
  );

  it("підкатегорія: UUID батька (обрізаний)", () => {
    expect(
      categoryCreateSchema.parse({ name: "Таксі", kind: "expense", parentId: ` ${PARENT_ID} ` }),
    ).toEqual({ name: "Таксі", kind: "expense", parentId: PARENT_ID });
  });

  it("некоректний батько — помилка поля parentId", () => {
    expect(errorsFor({ name: "Таксі", kind: "expense", parentId: "abc" })).toEqual({
      parentId: [CATEGORY_MESSAGES.invalidParent],
    });
    expect(errorsFor({ name: "Таксі", kind: "expense", parentId: 42 })).toEqual({
      parentId: [CATEGORY_MESSAGES.invalidParent],
    });
  });

  it.each(["", "   ", " \t"])("порожня назва %j — помилка поля", (name) => {
    expect(errorsFor({ name, kind: "expense" })).toEqual({
      name: [CATEGORY_MESSAGES.nameRequired],
    });
  });

  it("назва довша за 100 символів — помилка; рівно 100 — можна", () => {
    expect(errorsFor({ name: "я".repeat(101), kind: "expense" })).toEqual({
      name: [CATEGORY_MESSAGES.nameTooLong],
    });
    expect(
      categoryCreateSchema.parse({ name: "я".repeat(100), kind: "expense" }).name,
    ).toHaveLength(100);
  });

  it("невідомий чи відсутній тип — помилка поля", () => {
    expect(errorsFor({ name: "Спорт", kind: "transfer" })).toEqual({
      kind: [CATEGORY_MESSAGES.kindRequired],
    });
    expect(errorsFor({ name: "Спорт" })).toEqual({ kind: [CATEGORY_MESSAGES.kindRequired] });
  });

  it("не об'єкт — помилка рівня форми", () => {
    expect(categoryCreateSchema.safeParse("рядок").success).toBe(false);
  });
});

describe("categoryRenameSchema", () => {
  it("лише назва; інші поля відкидаються", () => {
    expect(
      categoryRenameSchema.parse({ name: " Таксі ", kind: "income", parentId: PARENT_ID }),
    ).toEqual({ name: "Таксі" });
  });

  it("порожня назва — помилка", () => {
    const parsed = categoryRenameSchema.safeParse({ name: " " });
    expect(parsed.success).toBe(false);
  });

  it("апостроф приводиться до ʼ (PRODUCT Q15)", () => {
    expect(categoryRenameSchema.parse({ name: " Здоров'я " })).toEqual({ name: "Здоровʼя" });
  });
});

describe("categoryIdSchema", () => {
  it("UUID — так, інше — ні", () => {
    expect(categoryIdSchema.safeParse(PARENT_ID).success).toBe(true);
    expect(categoryIdSchema.safeParse("1").success).toBe(false);
  });
});
