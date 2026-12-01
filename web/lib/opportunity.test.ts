import { describe, expect, test } from "vitest";
import { isTouch, opportunitiesOf, perOpportunity, positionPointsPerOpp } from "./opportunity";

describe("opportunitiesOf", () => {
  test("QB opportunities = pass_att + rush_att", () => {
    expect(opportunitiesOf({ pass_att: 30, rush_att: 4, rec_tgt: 0 }, "QB")).toBe(34);
  });
  test("WR opportunities = rush_att + rec_tgt", () => {
    expect(opportunitiesOf({ rec_tgt: 9, rush_att: 1, pass_att: 1 }, "WR")).toBe(10);
  });
  test("sacks are not opportunities", () => {
    expect(opportunitiesOf({ pass_att: 30, pass_sack: 3, pass_sack_yd: -20 }, "QB")).toBe(30);
    expect(opportunitiesOf({ pass_sack: 1 }, "QB")).toBe(0);
  });
  test("missing keys count as zero", () => {
    expect(opportunitiesOf({}, "RB")).toBe(0);
  });
});

describe("perOpportunity", () => {
  test("zero opportunities -> null", () => {
    expect(perOpportunity(2, 0)).toBeNull();
    expect(perOpportunity(2, -1)).toBeNull();
  });
  test("rounds to 2 dp", () => {
    expect(perOpportunity(10, 3)).toBe(3.33);
  });
});

describe("positionPointsPerOpp", () => {
  const totals = { rec: 100, rec_yd: 1200, rec_tgt: 150 };
  test("position average uses league scoring", () => {
    expect(positionPointsPerOpp(totals, { rec: 1, rec_yd: 0.1 }, "WR")).toBe(1.47);
    expect(positionPointsPerOpp(totals, { rec: 0.5, rec_yd: 0.1 }, "WR")).toBe(1.13);
  });
  test("empty totals -> null", () => {
    expect(positionPointsPerOpp({}, { rec: 1 }, "WR")).toBeNull();
  });
});

describe("isTouch", () => {
  test("carries (rush_att) or catches count; targets do not", () => {
    expect(isTouch({ stats: { rush_att: 1 } })).toBe(true);
    expect(isTouch({ stats: { rec: 1, rec_tgt: 1, rec_yd: 3 } })).toBe(true);
    expect(isTouch({ stats: { rec_tgt: 1 } })).toBe(false);
    expect(isTouch({ stats: { pass_att: 1, pass_cmp: 1, pass_yd: 10 } })).toBe(false);
  });
});
