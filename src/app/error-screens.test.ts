import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn(() => "/finance") }));
vi.mock("next/navigation", () => ({ usePathname: pathname }));

import { FormErrorMessage } from "@/shared/ui/form-error-message";

import AppError from "./(app)/error";
import RootError from "./error";

const error = Object.assign(new Error("connect ECONNREFUSED db.internal"), { digest: "987654" });

describe.each([
  ["(app)/error.tsx", AppError],
  ["error.tsx", RootError],
])("екран помилки %s", (_name, Screen) => {
  it("українською, з повтором і без технічних деталей", () => {
    const html = renderToStaticMarkup(createElement(Screen, { error, retry: () => {} }));
    expect(html).toContain("Не вдалося завантажити сторінку</h1>");
    expect(html).toContain("Спробувати ще раз");
    expect(html).toContain("На головну");
    expect(html).not.toContain("ECONNREFUSED");
    expect(html).not.toContain("987654");
  });

  it("на головній — без кнопки «На головну»", () => {
    pathname.mockReturnValueOnce("/");
    const html = renderToStaticMarkup(createElement(Screen, { error, retry: () => {} }));
    expect(html).not.toContain("На головну");
  });
});

describe("FormErrorMessage", () => {
  it("втрачена сесія — з посиланням на вхід у новій вкладці", () => {
    const html = renderToStaticMarkup(
      createElement(FormErrorMessage, { error: { type: "session", message: "Сесію завершено." } }),
    );
    expect(html).toMatch(/<a href="\/login" target="_blank"/);
  });

  it("інша помилка — лише текст", () => {
    const html = renderToStaticMarkup(
      createElement(FormErrorMessage, { error: { type: "server", message: "Збій" } }),
    );
    expect(html).toContain("Збій");
    expect(html).not.toContain("<a");
  });
});
