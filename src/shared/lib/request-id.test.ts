import { describe, expect, it } from "vitest";
import { z } from "zod";

import { newRequestId } from "./request-id";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newRequestId", () => {
  it("за наявності — crypto.randomUUID", () => {
    expect(newRequestId({ randomUUID: () => "x", getRandomValues: <T>(array: T) => array })).toBe(
      "x",
    );
  });

  it("без randomUUID (не secure context) — UUID v4 з getRandomValues, приймає z.uuid()", () => {
    const fallback = { getRandomValues: crypto.getRandomValues.bind(crypto) };
    const ids = Array.from({ length: 50 }, () => newRequestId(fallback));
    for (const id of ids) {
      expect(id).toMatch(UUID_V4);
      expect(z.uuid().safeParse(id).success).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("крайні байти: лише нулі й лише 0xff — коректні версія й варіант", () => {
    const fill = (value: number) => ({
      getRandomValues: <T extends ArrayBufferView | null>(array: T) => {
        (array as unknown as Uint8Array).fill(value);
        return array;
      },
    });
    expect(newRequestId(fill(0))).toBe("00000000-0000-4000-8000-000000000000");
    expect(newRequestId(fill(0xff))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });
});
