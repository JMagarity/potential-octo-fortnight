import { describe, expect, it } from "vitest";
import { formatEfficiency, formatPlayInputs, formatEpa, formatPlayRow, formatPoints, formatTotal, isLowValue, legendValues, LOW_VALUE, playSummary, scoringPlays } from "./playSummary";

const base = { qtr: 3, description: "", yardline100: null as number | null };
const play = (stats: Record<string, number>, over: Partial<typeof base> = {}, points = 0, epa: number | null | undefined = undefined) => ({ ...base, ...over, stats, points, epa });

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
  it("sacks: yards when known, plain Sacked otherwise, fumble appended", () => {
    expect(playSummary(play({ pass_sack: 1, pass_sack_yd: -7 }))).toBe("Sacked, −7\u00a0yds");
    expect(playSummary(play({ pass_sack: 1, pass_sack_yd: 0 }))).toBe("Sacked");
    expect(playSummary(play({ pass_sack: 1 }))).toBe("Sacked");
    expect(playSummary(play({ pass_sack: 1, pass_sack_yd: -10, fum_lost: 1 }))).toBe("Sacked, −10\u00a0yds, fumble lost");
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
    expect(formatPlayRow(play({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }, 6.1))).toBe("Q3 · 1-yd rush TD from the 1 · +6.1\u00a0pts");
    expect(formatPlayRow(play({ pass_int: 1 }, { qtr: 4 }, -2))).toBe("Q4 · Interception · −2.0\u00a0pts");
  });
  it("2-decimal play rows so QB lists sum", () => {
    expect(formatPlayRow(play({ rush_yd: 1, rush_td: 1 }, {}, 6.14))).toBe("Q3 · 1-yd rush TD · +6.14\u00a0pts");
    expect(formatPlayRow(play({ pass_yd: 9 }, {}, 0.36))).toBe("Q3 · 9-yd pass · +0.36\u00a0pts");
  });
  it("labels overtime", () => {
    expect(formatPlayRow(play({ rec: 1, rec_yd: 5 }, { qtr: 5 }, 1.5))).toBe("OT · 5-yd catch · +1.5\u00a0pts");
  });
});

describe("scoringPlays", () => {
  it("drops plays worth 0 points (0-yard carries, incomplete targets) but keeps negatives", () => {
    const plays = [play({ rush_att: 1 }, {}, 0), play({ rec: 1, rec_yd: 5 }, {}, 1.5), play({ pass_int: 1 }, {}, -2)];
    expect(scoringPlays(plays).map((p) => p.points)).toEqual([1.5, -2]);
  });
});

describe("formatEpa", () => {
  it("signs with a true minus, 1 decimal, null passes through", () => {
    expect(formatEpa(0.6)).toBe("+0.6");
    expect(formatEpa(-1.2)).toBe("−1.2");
    expect(formatEpa(0)).toBe("+0.0");
    expect(formatEpa(null)).toBeNull();
  });
});

describe("formatPlayRow with\u00a0EPA", () => {
  it("appends EPA after points", () => {
    expect(formatPlayRow(play({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }, 6, 0.6))).toBe(
      "Q3 · 1-yd rush TD from the 1 · +6.0\u00a0pts · +0.6\u00a0EPA",
    );
  });
  it("uses a true minus for negative\u00a0EPA", () => {
    expect(formatPlayRow(play({ pass_int: 1 }, { qtr: 4 }, -2, -4.2))).toBe("Q4 · Interception · −2.0\u00a0pts · −4.2\u00a0EPA");
  });
  it("omits the EPA part when EPA is null", () => {
    expect(formatPlayRow(play({ pass_int: 1 }, { qtr: 4 }, -2, null))).toBe("Q4 · Interception · −2.0\u00a0pts");
  });
});

describe("isLowValue", () => {
  it("is exposed as thresholds", () => expect(LOW_VALUE).toEqual({ minPoints: 5, maxEpa: 1.0 }));
  it("flags big points with little\u00a0EPA", () => expect(isLowValue({ points: 6, epa: 0.6 })).toBe(true));
  it("not when EPA is high", () => expect(isLowValue({ points: 6, epa: 2.1 })).toBe(false));
  it("not for negative plays", () => expect(isLowValue({ points: -2, epa: -3 })).toBe(false));
  it("not when EPA is unknown", () => expect(isLowValue({ points: 6, epa: null })).toBe(false));
  it("applies the thresholds exactly at their edges", () => {
    expect(isLowValue({ points: 5, epa: 0.94 })).toBe(true);
    expect(isLowValue({ points: 4.9, epa: 0 })).toBe(false);
    expect(isLowValue({ points: 6, epa: 1.0 })).toBe(false);
  });
  it("compares the EPA as displayed (1 decimal), so muted rows agree with the shown number", () => {
    expect(formatEpa(0.96)).toBe("+1.0");
    expect(isLowValue({ points: 6, epa: 0.96 })).toBe(false); // shows +1.0, not below 1.0
    expect(isLowValue({ points: 6, epa: 0.95 })).toBe(false);
    expect(isLowValue({ points: 6, epa: 0.949 })).toBe(true); // shows +0.9
  });
});

describe("formatEfficiency", () => {
  const adv = { epaTotal: 2.4, pointsPerOpp: 2.5, positionPointsPerOpp: 1.84, opportunities: 2 };
  it("builds the team-row line with the sample size and non-breaking units", () =>
    expect(formatEfficiency(adv, "WR")).toBe("EPA\u00a0+2.4 · 2.50\u00a0pts/opp (2) · WR\u00a0avg\u00a01.84"));
  it("renders — for null rates", () => {
    expect(formatEfficiency({ epaTotal: null, pointsPerOpp: null, positionPointsPerOpp: null, opportunities: 0 }, "WR")).toBe(
      "EPA\u00a0— · —\u00a0pts/opp (0) · WR\u00a0avg\u00a0—",
    );
  });
});

describe("formatPlayInputs", () => {
  it("shows the play points and opportunities behind the rate", () => {
    expect(formatPlayInputs(16.8, 5)).toBe("16.8\u00a0pts on 5\u00a0opp");
    expect(formatPlayInputs(-2, 1)).toBe("−2.0\u00a0pts on 1\u00a0opp");
  });
});
