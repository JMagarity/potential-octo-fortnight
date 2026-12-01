import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  getStatLines: vi.fn(),
  getPlayerIds: vi.fn(),
  getSnapPct: vi.fn(),
  getPositionStatTotals: vi.fn(),
}));
vi.mock("@/lib/sleeper", () => {
  class SleeperUnavailableError extends Error {}
  return {
    SleeperUnavailableError,
    getUser: vi.fn(),
    getLeague: vi.fn(),
    getUserRosterId: vi.fn(),
    getMatchup: vi.fn(),
    getCurrentWeek: vi.fn(),
  };
});

import * as db from "@/lib/db";
import * as sleeper from "@/lib/sleeper";
import { buildTeamReview } from "./review";

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const m = <T>(f: T) => f as unknown as ReturnType<typeof vi.fn>;

const line = (over = {}) => ({
  gameId: "g", playId: 1, qtr: 1, clock: "1:00", description: "", yardline100: 10, epa: 0.5, yac: null,
  stats: { rec: 1, rec_yd: 10 }, ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  m(sleeper.getUser).mockResolvedValue({ userId: "u1", displayName: "joey" });
  m(sleeper.getCurrentWeek).mockResolvedValue({ season: 2026, week: 12 });
  m(sleeper.getLeague).mockResolvedValue({ name: "L", scoringSettings: { rec: 1, rec_yd: 0.1 } });
  m(sleeper.getUserRosterId).mockResolvedValue(1);
  m(sleeper.getMatchup).mockResolvedValue({
    starters: ["1", "PHI"],
    players: ["3", "1", "PHI", "2", "4", "5"],
    playersPoints: { "1": 2, "2": 3, "3": 0, "4": 7, "5": 4, PHI: 9 },
    points: 11,
  });
  m(db.getPlayerIds).mockResolvedValue(new Map([
    ["1", { gsisId: "g1", name: "WR One", position: "WR" }],
    ["2", { gsisId: "g2", name: "WR Two", position: "WR" }],
    ["3", { gsisId: "g3", name: "WR Three", position: "WR" }],
    ["4", { gsisId: null, name: "No Map", position: "RB" }],
    ["5", { gsisId: "g5", name: "Kicker", position: "K" }],
    ["6", { gsisId: "g6", name: "Old Kicker", position: "PK" }],
    ["7", { gsisId: "g7", name: "Linebacker", position: "LB" }],
    ["8", { gsisId: "g8", name: "Punter", position: "PN" }],
    ["9", { gsisId: "g9", name: "Fullback", position: "FB" }],
    ["10", { gsisId: "g10", name: "New Guy", position: "WR" }],
  ]));
  m(db.getStatLines).mockResolvedValue(new Map([["g1", [line()]]]));
  m(db.getSnapPct).mockResolvedValue(new Map([["g1", 0.853]]));
  m(db.getPositionStatTotals).mockResolvedValue(new Map([["WR", { rec: 100, rec_yd: 1200, rec_tgt: 150 }]]));
});

describe("buildTeamReview", () => {
  test("starters ordered before bench; ok player has breakdown, advanced and Sleeper total", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.team.map((p) => p.sleeperId).slice(0, 2)).toEqual(["1", "PHI"]);
    expect(r.team.slice(0, 2).every((p) => p.isStarter)).toBe(true);
    expect(r.team.slice(2).every((p) => !p.isStarter)).toBe(true);
    const p1 = r.team[0];
    expect(p1.status).toBe("ok");
    expect(p1.total).toBe(2);
    expect(p1.breakdown?.adjustment).toBe(0);
    expect(p1.advanced).toEqual({
      epaTotal: 0.5, snapPct: 85.3, touches: 1, redZoneTouches: 1,
      opportunities: 0, pointsPerOpp: null, positionPointsPerOpp: 1.47,
    });
    expect(db.getStatLines).toHaveBeenCalledWith(2026, 12, expect.arrayContaining(["g1", "g2"]));
  });

  test("ok player gets opportunities, points per opp and position average", async () => {
    m(db.getStatLines).mockResolvedValue(new Map([["g1", [line({ stats: { rec: 1, rec_yd: 10, rec_tgt: 1 } }), line({ playId: 2, stats: { rush_att: 1, rush_yd: 4 } })]]]));
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const p = r.team[0];
    expect(p.advanced.opportunities).toBe(2);
    expect(p.advanced.pointsPerOpp).toBe(round(p.breakdown!.playSum / 2));
    expect(p.advanced.positionPointsPerOpp).toBe(1.47);
  });

  test("points per opportunity uses play-level points, not Sleeper's total, when there is an adjustment", async () => {
    m(sleeper.getMatchup).mockResolvedValue({
      starters: ["1"], players: ["1"], playersPoints: { "1": 9.5 }, points: 9.5,
    });
    // play-level: 1 rec + 10 yds = 2.0 pts on 2 opportunities; Sleeper says 9.5 (bonuses/corrections)
    m(db.getStatLines).mockResolvedValue(new Map([["g1", [line({ stats: { rec: 1, rec_yd: 10, rec_tgt: 2 } })]]]));
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const p = r.team[0];
    expect(p.breakdown!.playSum).toBe(2);
    expect(p.breakdown!.adjustment).toBe(7.5);
    expect(p.advanced.pointsPerOpp).toBe(1); // 2.0 / 2, not 9.5 / 2 = 4.75
  });

  test("no review has a verdict key", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    for (const p of r.team) expect("verdict" in p).toBe(false);
  });

  test("QB and WR use different opportunity rules and position averages", async () => {
    m(sleeper.getMatchup).mockResolvedValue({
      starters: ["1", "11"], players: ["1", "11"], playersPoints: { "1": 2, "11": 10 }, points: 12,
    });
    m(db.getPlayerIds).mockResolvedValue(new Map([
      ["1", { gsisId: "g1", name: "WR One", position: "WR" }],
      ["11", { gsisId: "g11", name: "QB One", position: "QB" }],
    ]));
    m(db.getStatLines).mockResolvedValue(new Map([
      ["g1", [line({ stats: { rec: 1, rec_yd: 10, rec_tgt: 2, pass_att: 5 } })]],
      ["g11", [line({ stats: { pass_att: 3, rush_att: 1, rec_tgt: 4 } })]],
    ]));
    m(db.getPositionStatTotals).mockResolvedValue(new Map([
      ["WR", { rec: 100, rec_yd: 1200, rec_tgt: 150 }],
      ["QB", { pass_att: 100, rush_att: 20, rec: 60 }],
    ]));
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const wr = r.team.find((p) => p.sleeperId === "1")!;
    const qb = r.team.find((p) => p.sleeperId === "11")!;
    expect(wr.advanced.opportunities).toBe(2);
    expect(qb.advanced.opportunities).toBe(4);
    expect(wr.advanced.positionPointsPerOpp).toBe(1.47);
    expect(qb.advanced.positionPointsPerOpp).toBe(0.5);
  });

  test("getPositionStatTotals is called once with breakdown positions present and throughWeek = week", async () => {
    await buildTeamReview("joey", "L1", 12);
    expect(db.getPositionStatTotals).toHaveBeenCalledTimes(1);
    expect(db.getPositionStatTotals).toHaveBeenCalledWith(2026, 12, ["WR"]);
  });

  test("player with Sleeper points but no stat lines is processing with Sleeper total", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const p = r.team.find((x) => x.sleeperId === "2")!;
    expect(p.status).toBe("processing");
    expect(p.total).toBe(3);
  });

  test("player with zero points and no stat lines is ok-empty, not processing", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const p = r.team.find((x) => x.sleeperId === "3")!;
    expect(p.status).toBe("ok");
    expect(p.advanced.pointsPerOpp).toBeNull();
  });

  test("K and DEF get no_breakdown with Sleeper total", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const k = r.team.find((x) => x.sleeperId === "5")!;
    const d = r.team.find((x) => x.sleeperId === "PHI")!;
    expect([k.status, k.total]).toEqual(["no_breakdown", 4]);
    expect([d.status, d.total, d.position, d.name]).toEqual(["no_breakdown", 9, "DEF", "PHI"]);
  });

  test("player with no gsis mapping gets no_breakdown", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const p = r.team.find((x) => x.sleeperId === "4")!;
    expect([p.status, p.total]).toEqual(["no_breakdown", 7]);
  });

  test("team points come from that week's matchup", async () => {
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    expect(r.teamPoints).toBe(11);
    expect(sleeper.getMatchup).toHaveBeenCalledWith("L1", 12, 1);
  });

  test("roster, starters and points come from that week's matchup, not today's roster", async () => {
    // Week 3: "10" was on the team then (since dropped), "2" started, "1" sat; "3" wasn't rostered yet.
    m(sleeper.getMatchup).mockResolvedValue({
      starters: ["2", "0", "10"],
      players: ["1", "2", "10"],
      playersPoints: { "1": 4, "2": 3, "10": 12.5 },
      points: 15.5,
    });
    m(db.getStatLines).mockResolvedValue(new Map([["g10", [line({ stats: { rec: 1, rec_yd: 15 } })]]]));
    const r = await buildTeamReview("joey", "L1", 3);
    if (r.kind !== "ok") throw new Error();
    expect(r.team.map((p) => [p.sleeperId, p.isStarter])).toEqual([["2", true], ["10", true], ["1", false]]);
    const dropped = r.team.find((p) => p.sleeperId === "10")!;
    expect([dropped.status, dropped.total, dropped.breakdown?.adjustment]).toEqual(["ok", 12.5, 10]);
    expect(r.teamPoints).toBe(15.5);
    expect(db.getPlayerIds).toHaveBeenCalledWith(["2", "10", "1"]);
  });

  test("no matchup for the week -> no_matchup", async () => {
    m(sleeper.getMatchup).mockResolvedValue(null);
    expect(await buildTeamReview("joey", "L1", 19)).toEqual({ kind: "no_matchup" });
  });

  test("only QB/RB/WR/TE/FB take the breakdown path; PK, LB, PN get no_breakdown", async () => {
    m(sleeper.getMatchup).mockResolvedValue({
      starters: ["6", "7", "8", "9"],
      players: ["6", "7", "8", "9"],
      playersPoints: { "6": 9, "7": 11, "8": 2, "9": 3 },
      points: 25,
    });
    const r = await buildTeamReview("joey", "L1", 12);
    if (r.kind !== "ok") throw new Error();
    const st = Object.fromEntries(r.team.map((p) => [p.position, p.status]));
    expect(st).toEqual({ PK: "no_breakdown", LB: "no_breakdown", PN: "no_breakdown", FB: "processing" });
    expect(db.getStatLines).toHaveBeenCalledWith(2026, 12, ["g9"]);
  });

  test("unknown user -> user_not_found", async () => {
    m(sleeper.getUser).mockResolvedValue(null);
    expect(await buildTeamReview("nobody", "L1", 12)).toEqual({ kind: "user_not_found" });
  });

  test("unknown league (null) -> league_not_found", async () => {
    m(sleeper.getLeague).mockResolvedValue(null);
    expect(await buildTeamReview("joey", "typo", 12)).toEqual({ kind: "league_not_found" });
  });

  test("no roster in league -> league_not_found", async () => {
    m(sleeper.getUserRosterId).mockResolvedValue(null);
    expect(await buildTeamReview("joey", "L1", 12)).toEqual({ kind: "league_not_found" });
  });

  test("SleeperUnavailableError -> sleeper_down", async () => {
    m(sleeper.getUser).mockRejectedValue(new sleeper.SleeperUnavailableError("down"));
    expect(await buildTeamReview("joey", "L1", 12)).toEqual({ kind: "sleeper_down" });
  });

  test("other errors propagate", async () => {
    m(sleeper.getUser).mockRejectedValue(new Error("boom"));
    await expect(buildTeamReview("joey", "L1", 12)).rejects.toThrow("boom");
  });
});
