import * as realDb from "@/lib/db";
import * as realSleeper from "@/lib/sleeper";
import { breakdownPlayer } from "./scoring";
import { isTouch, opportunitiesOf, perOpportunity, positionPointsPerOpp } from "./opportunity";

export type PlayerReview = {
  sleeperId: string;
  name: string;
  position: string;
  isStarter: boolean;
  total: number;
  status: "ok" | "processing" | "no_breakdown";
  breakdown?: ReturnType<typeof breakdownPlayer>;
  advanced: {
    epaTotal: number | null;
    snapPct: number | null;
    touches: number;
    redZoneTouches: number;
    opportunities: number;
    pointsPerOpp: number | null;
    positionPointsPerOpp: number | null;
  };
};

export type TeamReview =
  | { kind: "ok"; team: PlayerReview[]; teamPoints: number }
  | { kind: "user_not_found" }
  | { kind: "league_not_found" }
  | { kind: "no_matchup" }
  | { kind: "sleeper_down" };

/** The data sources review assembly reads. Defaults to the real Sleeper client and Postgres. */
export type ReviewDeps = {
  sleeper: Pick<typeof realSleeper, "getUser" | "getCurrentWeek" | "getLeague" | "getUserRosterId" | "getMatchup">;
  db: Pick<typeof realDb, "getPlayerIds" | "getStatLines" | "getSnapPct" | "getPositionStatTotals">;
};

/** Positions we have play-by-play stat lines for. Everything else (K, DEF, IDP, punters) shows Sleeper's total only. */
export const BREAKDOWN_POSITIONS = new Set(["QB", "RB", "WR", "TE", "FB"]);

const RED_ZONE = 20;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const NO_ADV = { epaTotal: null, snapPct: null, touches: 0, redZoneTouches: 0, opportunities: 0, pointsPerOpp: null, positionPointsPerOpp: null };

export async function buildTeamReview(
  username: string,
  leagueId: string,
  week: number,
  deps: ReviewDeps = { sleeper: realSleeper, db: realDb },
): Promise<TeamReview> {
  try {
    return await assemble(deps, username, leagueId, week);
  } catch (err) {
    if (err instanceof realSleeper.SleeperUnavailableError) return { kind: "sleeper_down" };
    throw err;
  }
}

async function assemble({ sleeper, db }: ReviewDeps, username: string, leagueId: string, week: number): Promise<TeamReview> {
  const user = await sleeper.getUser(username);
  if (!user) return { kind: "user_not_found" };
  const [{ season }, league, rosterId] = await Promise.all([
    sleeper.getCurrentWeek(),
    sleeper.getLeague(leagueId),
    sleeper.getUserRosterId(leagueId, user.userId),
  ]);
  if (!league || rosterId == null) return { kind: "league_not_found" };
  // That week's lineup and official points; today's roster would mislabel past weeks.
  const matchup = await sleeper.getMatchup(leagueId, week, rosterId);
  if (!matchup) return { kind: "no_matchup" };
  const points = matchup.playersPoints;

  const starters = new Set(matchup.starters);
  const ids = Array.from(new Set([...matchup.starters, ...matchup.players])).filter((id) => id && id !== "0");
  const meta = await db.getPlayerIds(ids);

  const infoOf = (id: string) => {
    const m = meta.get(id);
    if (m) return m;
    return { gsisId: null, name: id, position: /^[A-Za-z]+$/.test(id) ? "DEF" : "" };
  };
  const hasBreakdown = (i: { gsisId: string | null; position: string }) => !!i.gsisId && BREAKDOWN_POSITIONS.has(i.position);
  const gsisIds = ids
    .map((id) => infoOf(id))
    .filter(hasBreakdown)
    .map((i) => i.gsisId as string);
  const positions = Array.from(new Set(ids.map((id) => infoOf(id)).filter(hasBreakdown).map((i) => i.position)));
  const [lines, snaps, positionTotals] = await Promise.all([
    db.getStatLines(season, week, gsisIds),
    db.getSnapPct(season, week, gsisIds),
    db.getPositionStatTotals(season, week, positions),
  ]);

  const reviews: PlayerReview[] = ids.map((id) => {
    const info = infoOf(id);
    const total = points[id] ?? 0;
    const base = { sleeperId: id, name: info.name, position: info.position, isStarter: starters.has(id), total };
    if (!hasBreakdown(info)) {
      return { ...base, status: "no_breakdown" as const, advanced: NO_ADV };
    }
    const gsisId = info.gsisId as string;
    const playLines = lines.get(gsisId) ?? [];
    if (playLines.length === 0 && total !== 0) {
      return { ...base, status: "processing" as const, advanced: NO_ADV };
    }
    const breakdown = breakdownPlayer(playLines, league.scoringSettings, total);
    const touches = breakdown.plays.filter(isTouch);
    const epas = breakdown.plays.map((p) => p.epa).filter((e): e is number => e != null);
    const snap = snaps.get(gsisId);
    const opportunities = playLines.reduce((s, l) => s + opportunitiesOf(l.stats, info.position), 0);
    const posTotals = positionTotals.get(info.position);
    return {
      ...base,
      status: "ok" as const,
      breakdown,
      advanced: {
        epaTotal: epas.length ? round2(epas.reduce((s, e) => s + e, 0)) : null,
        snapPct: snap == null ? null : round1(snap * 100),
        touches: touches.length,
        redZoneTouches: touches.filter((p) => p.yardline100 != null && p.yardline100 <= RED_ZONE).length,
        opportunities,
        pointsPerOpp: perOpportunity(breakdown.playSum, opportunities),
        positionPointsPerOpp: posTotals ? positionPointsPerOpp(posTotals, league.scoringSettings, info.position) : null,
      },
    };
  });

  // Starters first in that week's slot order; bench in roster order.
  const slot = new Map(matchup.starters.map((id, i) => [id, i]));
  const ordered = [
    ...reviews.filter((r) => r.isStarter).sort((a, b) => (slot.get(a.sleeperId) ?? 0) - (slot.get(b.sleeperId) ?? 0)),
    ...reviews.filter((r) => !r.isStarter),
  ];
  return { kind: "ok", team: ordered, teamPoints: matchup.points };
}
