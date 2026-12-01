import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  getStatLines: vi.fn(),
  getPlayerIds: vi.fn(),
  getSnapPct: vi.fn(),
}));
vi.mock("@/lib/sleeper", () => {
  class SleeperUnavailableError extends Error {}
  return {
    SleeperUnavailableError,
    getUser: vi.fn(),
    getLeague: vi.fn(),
    getUserRoster: vi.fn(),
    getMatchupPoints: vi.fn(),
    getCurrentWeek: vi.fn(),
  };
});

import * as db from "@/lib/db";
import * as sleeper from "@/lib/sleeper";
import { buildTeamReview } from "./review";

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
  m(sleeper.getUserRoster).mockResolvedValue({ rosterId: 1, starters: ["1", "PHI"], players: ["3", "1", "PHI", "2", "4", "5"] });
  m(sleeper.getMatchupPoints).mockResolvedValue({ "1": 2, "2": 3, "3": 0, "4": 7, "5": 4, PHI: 9 });
  m(db.getPlayerIds).mockResolvedValue(new Map([
    ["1", { gsisId: "g1", name: "WR One", position: "WR" }],
    ["2", { gsisId: "g2", name: "WR Two", position: "WR" }],
    ["3", { gsisId: "g3", name: "WR Three", position: "WR" }],
    ["4", { gsisId: null, name: "No Map", position: "RB" }],
    ["5", { gsisId: "g5", name: "Kicker", position: "K" }],
  ]));
  m(db.getStatLines).mockResolvedValue(new Map([["g1", [line()]]]));
  m(db.getSnapPct).mockResolvedValue(new Map([["g1", 0.853]]));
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
    expect(p1.advanced).toEqual({ epaTotal: 0.5, snapPct: 85.3, touches: 1, redZoneTouches: 1 });
    expect(db.getStatLines).toHaveBeenCalledWith(2026, 12, expect.arrayContaining(["g1", "g2"]));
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
    expect(p.verdict).toBeUndefined();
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

  test("unknown user -> user_not_found", async () => {
    m(sleeper.getUser).mockResolvedValue(null);
    expect(await buildTeamReview("nobody", "L1", 12)).toEqual({ kind: "user_not_found" });
  });

  test("unknown league (null) -> league_not_found", async () => {
    m(sleeper.getLeague).mockResolvedValue(null);
    expect(await buildTeamReview("joey", "typo", 12)).toEqual({ kind: "league_not_found" });
  });

  test("no roster in league -> league_not_found", async () => {
    m(sleeper.getUserRoster).mockResolvedValue(null);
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
