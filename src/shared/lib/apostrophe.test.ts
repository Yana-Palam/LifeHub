import { describe, expect, it } from "vitest";

import { apostropheVariants } from "./apostrophe";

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
