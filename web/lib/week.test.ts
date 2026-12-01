import { describe, expect, test } from "vitest";
import { pickDefaultWeek } from "./week";

describe("pickDefaultWeek", () => {
  test("newest loaded week wins over Sleeper's week - 1", () => {
    expect(pickDefaultWeek(11, 13)).toBe(11);
    expect(pickDefaultWeek(13, 13)).toBe(13);
  });
  test("capped at Sleeper's current week", () => {
    expect(pickDefaultWeek(14, 13)).toBe(13);
  });
  test("falls back to week - 1 when nothing is loaded", () => {
    expect(pickDefaultWeek(null, 13)).toBe(12);
  });
  test("never below week 1 (offseason week 0, week 1)", () => {
    expect(pickDefaultWeek(null, 0)).toBe(1);
    expect(pickDefaultWeek(null, 1)).toBe(1);
    expect(pickDefaultWeek(5, 0)).toBe(1);
  });
});
