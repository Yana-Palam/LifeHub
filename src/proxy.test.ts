import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";

import { config } from "./proxy";

const runsProxy = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("matcher proxy", () => {
  it("іконки сайту віддаються без сесії (потрібні на сторінці входу)", () => {
    expect(runsProxy("/favicon.ico")).toBe(false);
    expect(runsProxy("/icon.svg")).toBe(false);
    expect(runsProxy("/apple-icon.png")).toBe(false);
  });

  it("статика Next.js не проходить через proxy", () => {
    expect(runsProxy("/_next/static/chunks/main.js")).toBe(false);
  });

  it("сторінки й API проходять через proxy", () => {
    expect(runsProxy("/")).toBe(true);
    expect(runsProxy("/login")).toBe(true);
    expect(runsProxy("/finance")).toBe(true);
    expect(runsProxy("/api/export/transactions")).toBe(true);
  });

  it("схожі на іконки шляхи не обходять proxy", () => {
    expect(runsProxy("/icon.svg.bak")).toBe(true);
    expect(runsProxy("/travel/icon.svg")).toBe(true);
    expect(runsProxy("/apple-icon.png/x")).toBe(true);
    expect(runsProxy("/travel/files/ticket.png")).toBe(true);
  });
});
