import { describe, expect, test } from "vitest";
import { breakdownPlayer, type StatLine } from "./scoring";
import { verdictFor } from "./verdict";

const settings = { rush_yd: 0.1, rec: 1, rec_yd: 0.1, rush_td: 6, rec_td: 6 };

let n = 0;
function line(stats: Record<string, number>, over: Partial<StatLine> = {}): StatLine {
  n += 1;
  return { gameId: "g", playId: n, qtr: 1, clock: "10:00", description: "", yardline100: 50, epa: 0, yac: null, stats, ...over };
}
const bd = (lines: StatLine[], total?: number) => {
  const sum = breakdownPlayer(lines, settings, 0).playSum;
  return breakdownPlayer(lines, settings, total ?? sum);
};

describe("verdictFor", () => {
  test("no plays -> null", () => {
    expect(verdictFor(breakdownPlayer([], settings, 3))).toBeNull();
  });

  test("Chris Rodriguez: three TDs from the 1 -> TD-dependent", () => {
    const lines = [1, 1, 1].map(() => line({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }));
    lines.push(line({ rush_yd: 20 }));
    expect(verdictFor(bd(lines))).toBe("TD-dependent");
  });

  test("TD-dependent requires most TDs inside the 5", () => {
    const lines = [
      line({ rush_yd: 30, rush_td: 1 }, { yardline100: 30 }),
      line({ rush_yd: 25, rush_td: 1 }, { yardline100: 25 }),
      line({ rush_yd: 1, rush_td: 1 }, { yardline100: 1 }),
    ];
    expect(verdictFor(bd(lines))).not.toBe("TD-dependent");
  });

  test("Big-play driven: one 60-yard catch dominates", () => {
    const lines = [line({ rec: 1, rec_yd: 60 }), ...[1, 2, 3, 4].map(() => line({ rec: 1, rec_yd: 5 }))];
    expect(verdictFor(bd(lines))).toBe("Big-play driven");
  });

  test("Big-play needs 20+ yards", () => {
    // one 6-point play (a TD from the 1) dominating is TD-dependent or null, not big-play
    const lines = [line({ rush_td: 1, rush_yd: 1 }, { yardline100: 10 }), line({ rush_yd: 2 })];
    expect(verdictFor(bd(lines))).not.toBe("Big-play driven");
  });

  test("Volume, no luck: 15 touches, no TDs", () => {
    const lines = Array.from({ length: 15 }, () => line({ rush_yd: 4 }));
    expect(verdictFor(bd(lines))).toBe("Volume, no luck");
  });

  test("Efficient: EPA total >= 3", () => {
    const lines = Array.from({ length: 6 }, () => line({ rec: 1, rec_yd: 12 }, { epa: 0.6 }));
    expect(verdictFor(bd(lines))).toBe("Efficient");
  });

  test("Quiet day: total under 5", () => {
    expect(verdictFor(bd([line({ rec: 1, rec_yd: 8 })], 1.8))).toBe("Quiet day");
  });

  test("otherwise null", () => {
    const lines = Array.from({ length: 6 }, () => line({ rec: 1, rec_yd: 12 }));
    expect(verdictFor(bd(lines))).toBeNull();
  });
});
