import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { parseWeek, safeDecode } from "./params";

describe("safeDecode", () => {
  it("decodes valid escapes and survives malformed ones", () => {
    expect(safeDecode("a%20b")).toBe("a b");
    expect(safeDecode("%E0%A4%A")).toBe("%E0%A4%A");
  });
});

describe("parseWeek", () => {
  it("accepts 1..25", () => {
    expect(parseWeek("11")).toBe(11);
  });
  it.each(["abc", "0", "26", "1.5", ""])("rejects %s", (v) => {
    expect(() => parseWeek(v)).toThrow("NEXT_NOT_FOUND");
  });
});
