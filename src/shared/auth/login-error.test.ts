import { describe, expect, it } from "vitest";

import { loginErrorMessage } from "./login-error";

describe("loginErrorMessage", () => {
  it("блокування — з хвилинами до розблокування", () => {
    expect(loginErrorMessage("locked:7")).toBe("Забагато невдалих спроб. Спробуйте через 7 хв.");
  });

  it.each([["invalid"], ["credentials"], [undefined], ["locked:"], ["locked:abc"]])(
    "інші коди (%j) — загальне повідомлення без підказок",
    (code) => {
      expect(loginErrorMessage(code)).toBe("Невірний email або пароль.");
    },
  );
});
