import { describe, expect, it } from "vitest";
import { formatPlayRow, formatPoints, playSummary, scoringPlays } from "./playSummary";

const base = { qtr: 3, description: "", yardline100: null as number | null };
const play = (stats: Record<string, number>, over: Partial<typeof base> = {}, points = 0) => ({ ...base, ...over, stats, points });

describe("formatPoints", () => {
  it("signs and uses a true minus", () => {
    expect(formatPoints(6.1)).toBe("+6.1");
    expect(formatPoints(-2)).toBe("−2.0");
    expect(formatPoints(0)).toBe("+0.0");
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
