import { describe, expect, test } from "vitest";
import { breakdownPlayer, scorePlay, type StatLine } from "./scoring";

const PPR = { rec: 1, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6, pass_yd: 0.04, pass_td: 4, pass_int: -1, fum_lost: -2, rush_2pt: 2 };

function line(over: Partial<StatLine> = {}): StatLine {
  return {
    gameId: "g1",
    playId: 1,
    qtr: 1,
    clock: "10:00",
    description: "play",
    yardline100: null,
    epa: null,
    yac: null,
    stats: {},
    ...over,
  };
}

describe("scoring", () => {
  test("full PPR receiving TD", () => expect(scorePlay({ rec: 1, rec_yd: 12, rec_td: 1 }, PPR)).toBeCloseTo(8.2));
  test("half PPR changes reception value", () => expect(scorePlay({ rec: 1 }, { ...PPR, rec: 0.5 })).toBe(0.5));
  test("three 1-yd TDs are TD-sourced", () => {
    const lines = [1, 2, 3].map(i => line({ playId: i, yardline100: 1, stats: { rush_yd: 1, rush_td: 1 } }));
    const b = breakdownPlayer(lines, PPR, 18.3);
    expect(b.bySource.td).toBe(18); expect(b.bySource.yards).toBeCloseTo(0.3); expect(b.adjustment).toBe(0);
  });
  test("gap from Sleeper total becomes adjustment, total stays official", () => {
    const b = breakdownPlayer([line({ stats: { rush_yd: 100 } })], { ...PPR, bonus_rush_yd_100: 3 }, 13);
    expect(b.playSum).toBe(10); expect(b.adjustment).toBe(3); expect(b.total).toBe(13);
  });
  test("unknown keys score 0 and 2pt/int/fumble map to other", () => {
    expect(scorePlay({ weird: 5 }, PPR)).toBe(0);
    const b = breakdownPlayer([line({ stats: { rush_2pt: 1, pass_int: 1, rec: 1 } })], PPR, 2);
    expect(b.bySource.other).toBe(1);
    expect(b.bySource.receptions).toBe(1);
    expect(b.plays[0].points).toBe(2);
  });
  test("rounds float noise per play", () => expect(scorePlay({ rec_yd: 3 }, PPR)).toBe(0.3));
});
