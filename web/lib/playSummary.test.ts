import { describe, expect, it } from "vitest";
import { formatPlayRow, formatPoints, formatTotal, legendValues, playSummary, scoringPlays } from "./playSummary";

const base = { qtr: 3, description: "", yardline100: null as number | null };
const play = (stats: Record<string, number>, over: Partial<typeof base> = {}, points = 0) => ({ ...base, ...over, stats, points });

describe("formatPoints", () => {
  it("signs and uses a true minus", () => {
    expect(formatPoints(6.1)).toBe("+6.1");
    expect(formatPoints(-2)).toBe("−2.0");
    expect(formatPoints(0)).toBe("+0.0");
  });
  it("shows 2 decimals when the points aren't a multiple of 0.1", () => {
    expect(formatPoints(6.14)).toBe("+6.14");
    expect(formatPoints(0.04)).toBe("+0.04");
    expect(formatPoints(-0.36)).toBe("−0.36");
    expect(formatPoints(4.16)).toBe("+4.16");
    expect(formatPoints(1.6000000000000001)).toBe("+1.6");
    expect(formatPoints(0.30000000000000004)).toBe("+0.3");
  });
});

describe("formatTotal", () => {
  it("unsigned, same precision rule", () => {
    expect(formatTotal(9.86)).toBe("9.86");
    expect(formatTotal(15.1)).toBe("15.1");
    expect(formatTotal(8)).toBe("8.0");
    expect(formatTotal(-1.5)).toBe("−1.5");
  });
});

describe("legendValues", () => {
  const sum = (v: { value: number }[]) => Math.round(v.reduce((s, x) => s + x.value, 0) * 100) / 100;
  it("legend values add up exactly to the displayed total", () => {
    // 25 QB completions at 0.04/yd: 1-decimal rounding would drift from the total
    const v = legendValues({ td: 4, yards: 11.88, receptions: 0, other: -2 }, 13.92);
    expect(v.map((x) => [x.key, formatPoints(x.value)])).toEqual([["td", "+4.0"], ["yards", "+11.88"], ["other", "−1.96"]]);
    expect(sum(v)).toBe(13.92);
  });
  it("folds the gap to Sleeper's total into Other and drops zero segments", () => {
    const v = legendValues({ td: 6, yards: 3.46, receptions: 2, other: 0 }, 12.46);
    expect(v).toEqual([{ key: "td", value: 6 }, { key: "yards", value: 3.46 }, { key: "receptions", value: 2 }, { key: "other", value: 1 }]);
    expect(legendValues({ td: 0, yards: 1.55, receptions: 1, other: 0 }, 2.55).map((x) => x.key)).toEqual(["yards", "receptions"]);
  });
});

describe("playSummary", () => {
  it("rush TD from the 1", () => {
    expect(playSummary(play({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }))).toBe("1-yd rush TD from the 1");
  });
  it("long rush TD omits the from clause", () => {
    expect(playSummary(play({ rush_yd: 45, rush_td: 1 }, { yardline100: 45 }))).toBe("45-yd rush TD");
  });
  it("plain rush", () => {
    expect(playSummary(play({ rush_yd: 7 }))).toBe("7-yd rush");
  });
  it("catch and receiving TD", () => {
    expect(playSummary(play({ rec: 1, rec_yd: 12 }))).toBe("12-yd catch");
    expect(playSummary(play({ rec: 1, rec_yd: 30, rec_td: 1 }))).toBe("30-yd TD catch");
  });
  it("pass TD and interception", () => {
    expect(playSummary(play({ pass_yd: 12, pass_td: 1 }))).toBe("12-yd TD pass");
    expect(playSummary(play({ pass_int: 1 }))).toBe("Interception");
    expect(playSummary(play({ pass_yd: 9 }))).toBe("9-yd pass");
  });
  it("volume-only plays: 0-yard carry, incomplete target, incomplete pass", () => {
    expect(playSummary(play({ rush_att: 1 }))).toBe("0-yd rush");
    expect(playSummary(play({ rush_att: 1, rush_yd: 12, rush_fd: 1 }))).toBe("12-yd rush");
    expect(playSummary(play({ rec_tgt: 1 }))).toBe("Incomplete target");
    expect(playSummary(play({ pass_att: 1, pass_inc: 1 }))).toBe("Incomplete pass");
    expect(playSummary(play({ pass_att: 1, pass_cmp: 1, pass_yd: 9, pass_fd: 1 }))).toBe("9-yd pass");
    expect(playSummary(play({ rec_tgt: 1, rec: 1 }))).toBe("0-yd catch");
  });
  it("two-point and fumble", () => {
    expect(playSummary(play({ rush_2pt: 1 }))).toBe("2-pt rush");
    expect(playSummary(play({ rush_yd: 3, fum_lost: 1 }))).toBe("3-yd rush, fumble lost");
  });
  it("falls back to truncated description", () => {
    const d = "x".repeat(100);
    const s = playSummary(play({ weird: 1 }, { description: d }));
    expect(s.length).toBeLessThanOrEqual(48);
    expect(s.endsWith("…")).toBe(true);
    expect(playSummary(play({}, { description: "short one" }))).toBe("short one");
  });
});

describe("formatPlayRow", () => {
  it("matches the spec format", () => {
    expect(formatPlayRow(play({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }, 6.1))).toBe("Q3 · 1-yd rush TD from the 1 · +6.1");
    expect(formatPlayRow(play({ pass_int: 1 }, { qtr: 4 }, -2))).toBe("Q4 · Interception · −2.0");
  });
  it("2-decimal play rows so QB lists sum", () => {
    expect(formatPlayRow(play({ rush_yd: 1, rush_td: 1 }, {}, 6.14))).toBe("Q3 · 1-yd rush TD · +6.14");
    expect(formatPlayRow(play({ pass_yd: 9 }, {}, 0.36))).toBe("Q3 · 9-yd pass · +0.36");
  });
  it("labels overtime", () => {
    expect(formatPlayRow(play({ rec: 1, rec_yd: 5 }, { qtr: 5 }, 1.5))).toBe("OT · 5-yd catch · +1.5");
  });
});

describe("scoringPlays", () => {
  it("drops plays worth 0 points (0-yard carries, incomplete targets) but keeps negatives", () => {
    const plays = [play({ rush_att: 1 }, {}, 0), play({ rec: 1, rec_yd: 5 }, {}, 1.5), play({ pass_int: 1 }, {}, -2)];
    expect(scoringPlays(plays).map((p) => p.points)).toEqual([1.5, -2]);
  });
});
