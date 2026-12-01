// Test-only data source. Selected by lib/data.ts when SNAP_FIXTURES=1.
// data.json holds raw Sleeper responses and database rows; the real lib/review.ts
// assembles the team review from them, so Playwright exercises the production logic.
import { SleeperUnavailableError, type Matchup } from "@/lib/sleeper";
import { buildTeamReview as realBuildTeamReview, type ReviewDeps, type TeamReview } from "@/lib/review";
import type { StatLine } from "@/lib/scoring";
import data from "./data.json";

type PlayerMeta = { gsisId: string | null; name: string; position: string };

const d = data as unknown as {
  state: { season: number; week: number };
  loadedWeek: Record<string, number>;
  users: Record<string, { userId: string; displayName: string }>;
  down: string[];
  leagues: Record<string, { leagueId: string; name: string }[]>;
  league: Record<string, { name: string; scoringSettings: Record<string, number> }>;
  rosters: Record<string, Record<string, number>>;
  matchups: Record<string, Record<string, Matchup>>;
  players: Record<string, PlayerMeta>;
  statLines: Record<string, Record<string, StatLine[]>>;
  snaps: Record<string, Record<string, number>>;
  leagueTotals: Record<string, Record<string, number>>;
};

export async function getUser(username: string) {
  if (d.down.includes(username.toLowerCase())) throw new SleeperUnavailableError("fixture: down");
  return d.users[username.toLowerCase()] ?? null;
}
export async function getLeagues(userId: string) {
  return d.leagues[userId] ?? [];
}
export async function getCurrentWeek() {
  return d.state;
}
export async function latestLoadedWeek(season: number): Promise<number | null> {
  return d.loadedWeek[String(season)] ?? null;
}

const deps: ReviewDeps = {
  sleeper: {
    getUser,
    getCurrentWeek,
    getLeague: async (leagueId) => d.league[leagueId] ?? null,
    getUserRosterId: async (leagueId, userId) => d.rosters[leagueId]?.[userId] ?? null,
    getMatchup: async (leagueId, week) => d.matchups[leagueId]?.[String(week)] ?? null,
  },
  db: {
    getPlayerIds: async (ids) => new Map(ids.filter((id) => d.players[id]).map((id) => [id, d.players[id]])),
    getStatLines: async (_season, week, gsisIds) => {
      const byId = d.statLines[String(week)] ?? {};
      return new Map(gsisIds.filter((g) => byId[g]).map((g) => [g, byId[g]]));
    },
    getSnapPct: async (_season, week, gsisIds) => {
      const byId = d.snaps[String(week)] ?? {};
      return new Map(gsisIds.filter((g) => byId[g] != null).map((g) => [g, byId[g]]));
    },
    // Season-to-date totals per position: synthetic league-wide totals (realistic averages) plus the fixture's own stat lines (weeks 1..throughWeek).
    getPositionStatTotals: async (_season, throughWeek, positions) => {
      const posOf = new Map(Object.values(d.players).filter((m) => m.gsisId).map((m) => [m.gsisId as string, m.position]));
      const out = new Map<string, Record<string, number>>();
      for (const pos of positions) if (d.leagueTotals[pos]) out.set(pos, { ...d.leagueTotals[pos] });
      for (const [week, byId] of Object.entries(d.statLines)) {
        if (Number(week) > throughWeek) continue;
        for (const [gsisId, lines] of Object.entries(byId)) {
          const pos = posOf.get(gsisId);
          if (!pos || !positions.includes(pos)) continue;
          const totals = out.get(pos) ?? {};
          for (const l of lines) for (const [k, v] of Object.entries(l.stats)) totals[k] = (totals[k] ?? 0) + v;
          out.set(pos, totals);
        }
      }
      return out;
    },
  },
};

export function buildTeamReview(username: string, leagueId: string, week: number): Promise<TeamReview> {
  return realBuildTeamReview(username, leagueId, week, deps);
}
