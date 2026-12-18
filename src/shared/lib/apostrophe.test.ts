import { describe, expect, it } from "vitest";

import { apostropheVariants, normalizeApostrophes } from "./apostrophe";

describe("apostropheVariants", () => {
  it("текст без апострофа — лише він сам", () => {
    expect(apostropheVariants("Кава")).toEqual(["Кава"]);
    expect(apostropheVariants("")).toEqual([""]);
  });

  it.each(["Здоров'я", "Здоров’я", "Здоровʼя"])("«%s» — три варіанти знака", (text) => {
    expect(apostropheVariants(text)).toEqual(["Здоровʼя", "Здоров'я", "Здоров’я"]);
  });

  it("усі апострофи замінюються одним знаком", () => {
    expect(apostropheVariants("п'ять м’ячів")).toEqual([
      "пʼять мʼячів",
      "п'ять м'ячів",
      "п’ять м’ячів",
    ]);
  });
});

describe("normalizeApostrophes", () => {
  it.each(["Здоров'я", "Здоров’я", "Здоровʼя"])("«%s» → «Здоровʼя»", (text) => {
    expect(normalizeApostrophes(text)).toBe("Здоровʼя");
  });

  it("змішані апострофи в одному тексті — усі канонічні", () => {
    expect(normalizeApostrophes("п'ять м’ячів і обʼєм")).toBe("пʼять мʼячів і обʼєм");
  });

  it("текст без апострофа не змінюється; довжина зберігається", () => {
    expect(normalizeApostrophes("Кава")).toBe("Кава");
    expect(normalizeApostrophes("")).toBe("");
    expect(normalizeApostrophes("''’’")).toHaveLength(4);
  });

  it("інші схожі знаки (лапки, гравіс, штрих) не чіпає", () => {
    expect(normalizeApostrophes("«Кава» `x` ′ ‘")).toBe("«Кава» `x` ′ ‘");
  });
});
