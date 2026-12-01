import { afterEach, describe, expect, test, vi } from "vitest";
import {
  SleeperUnavailableError,
  getCurrentWeek,
  getLeague,
  getLeagues,
  getMatchupPoints,
  getUser,
  getUserRoster,
} from "./sleeper";

function mockFetch(responses: Array<{ status?: number; body?: unknown } | Error>) {
  const fn = vi.fn();
  for (const r of responses) {
    if (r instanceof Error) fn.mockRejectedValueOnce(r);
    else {
      const status = r.status ?? 200;
      fn.mockResolvedValueOnce({
        ok: status >= 200 && status < 300,
        status,
        json: async () => r.body,
      });
    }
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("sleeper client", () => {
  test("unknown username returns null (null body)", async () => {
    mockFetch([{ body: null }]);
    expect(await getUser("nobody")).toBeNull();
  });

  test("unknown username returns null (404)", async () => {
    mockFetch([{ status: 404 }]);
    expect(await getUser("nobody")).toBeNull();
  });

  test("known user maps fields, encodes username, uses 3600 revalidate", async () => {
    const f = mockFetch([{ body: { user_id: "42", username: "a b", display_name: "Joey" } }]);
    expect(await getUser("a b/c")).toEqual({ userId: "42", displayName: "Joey" });
    expect(f).toHaveBeenCalledWith("https://api.sleeper.app/v1/user/a%20b%2Fc", { next: { revalidate: 3600 } });
  });

  test("user with no NFL leagues returns []", async () => {
    mockFetch([{ body: [] }]);
    expect(await getLeagues("42", 2026)).toEqual([]);
  });

  test("leagues map ids and names; null body gives []", async () => {
    const f = mockFetch([{ body: [{ league_id: "L1", name: "Main", extra: 1 }] }, { body: null }]);
    expect(await getLeagues("42", 2026)).toEqual([{ leagueId: "L1", name: "Main" }]);
    expect(f.mock.calls[0][0]).toBe("https://api.sleeper.app/v1/user/42/leagues/nfl/2026");
    expect(await getLeagues("42", 2026)).toEqual([]);
  });

  test("league returns name and scoring settings", async () => {
    mockFetch([{ body: { name: "Main", scoring_settings: { rec: 1 } } }]);
    expect(await getLeague("L1")).toEqual({ name: "Main", scoringSettings: { rec: 1 } });
  });

  test("league with null body (unknown id) returns null", async () => {
    mockFetch([{ body: null }]);
    expect(await getLeague("typo")).toBeNull();
  });

  test("5xx throws SleeperUnavailableError", async () => {
    mockFetch([{ status: 503 }]);
    await expect(getLeague("L1")).rejects.toBeInstanceOf(SleeperUnavailableError);
  });

  test("network failure throws SleeperUnavailableError", async () => {
    mockFetch([new TypeError("fetch failed")]);
    await expect(getLeagues("42", 2026)).rejects.toBeInstanceOf(SleeperUnavailableError);
  });

  test("unexpected 4xx throws SleeperUnavailableError", async () => {
    mockFetch([{ status: 429 }, { status: 404 }]);
    await expect(getLeague("L1")).rejects.toBeInstanceOf(SleeperUnavailableError);
    await expect(getLeague("nope")).rejects.toBeInstanceOf(SleeperUnavailableError);
  });

  test("user roster matches owner, uses 300 revalidate", async () => {
    const rosters = [
      { roster_id: 1, owner_id: "9", starters: ["a"], players: ["a", "b"] },
      { roster_id: 2, owner_id: "42", starters: ["c"], players: ["c", "d"] },
    ];
    const f = mockFetch([{ body: rosters }]);
    expect(await getUserRoster("L1", "42")).toEqual({ rosterId: 2, starters: ["c"], players: ["c", "d"] });
    expect(f).toHaveBeenCalledWith("https://api.sleeper.app/v1/league/L1/rosters", { next: { revalidate: 300 } });
  });

  test("user roster matches co-owner, tolerates null players, null when absent", async () => {
    const rosters = [{ roster_id: 3, owner_id: "9", co_owners: ["42"], starters: ["x"], players: null }];
    mockFetch([{ body: rosters }, { body: rosters }]);
    expect(await getUserRoster("L1", "42")).toEqual({ rosterId: 3, starters: ["x"], players: [] });
    expect(await getUserRoster("L1", "77")).toBeNull();
  });

  test("matchup points keyed by player id for the user's roster only", async () => {
    const f = mockFetch([
      {
        body: [
          { roster_id: 1, players_points: { a: 1.5 } },
          { roster_id: 2, players_points: { c: 20.2, d: 0 } },
        ],
      },
      { body: [{ roster_id: 1, players_points: { a: 1 } }] },
    ]);
    expect(await getMatchupPoints("L1", 13, 2)).toEqual({ c: 20.2, d: 0 });
    expect(f).toHaveBeenCalledWith("https://api.sleeper.app/v1/league/L1/matchups/13", { next: { revalidate: 300 } });
    expect(await getMatchupPoints("L1", 13, 2)).toEqual({});
  });

  test("current week parses string season to number", async () => {
    mockFetch([{ body: { season: "2026", week: 13, season_type: "regular" } }]);
    expect(await getCurrentWeek()).toEqual({ season: 2026, week: 13 });
  });
});
