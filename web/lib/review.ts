import * as db from "@/lib/db";
import * as sleeper from "@/lib/sleeper";
import { breakdownPlayer } from "./scoring";
import { isTouch, verdictFor, type Verdict } from "./verdict";

export type PlayerReview = {
  sleeperId: string;
  name: string;
  position: string;
  isStarter: boolean;
  total: number;
  status: "ok" | "processing" | "no_breakdown";
  breakdown?: ReturnType<typeof breakdownPlayer>;
  verdict?: Verdict;
  advanced: { epaTotal: number | null; snapPct: number | null; touches: number; redZoneTouches: number };
};

export type TeamReview = { kind: "ok"; team: PlayerReview[] } | { kind: "user_not_found" } | { kind: "league_not_found" } | { kind: "sleeper_down" };

const RED_ZONE = 20;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const NO_ADV = { epaTotal: null, snapPct: null, touches: 0, redZoneTouches: 0 };

export async function buildTeamReview(username: string, leagueId: string, week: number): Promise<TeamReview> {
  try {
    return await assemble(username, leagueId, week);
  } catch (err) {
    if (err instanceof sleeper.SleeperUnavailableError) return { kind: "sleeper_down" };
    throw err;
  }
}

async function assemble(username: string, leagueId: string, week: number): Promise<TeamReview> {
  const user = await sleeper.getUser(username);
  if (!user) return { kind: "user_not_found" };
  const [{ season }, league, roster] = await Promise.all([
    sleeper.getCurrentWeek(),
    sleeper.getLeague(leagueId),
    sleeper.getUserRoster(leagueId, user.userId),
  ]);
  if (!league || !roster) return { kind: "league_not_found" };
  const points = await sleeper.getMatchupPoints(leagueId, week, roster.rosterId);

  const starters = new Set(roster.starters);
  const ids = Array.from(new Set([...roster.starters, ...roster.players])).filter((id) => id && id !== "0");
  const meta = await db.getPlayerIds(ids);

  const infoOf = (id: string) => {
    const m = meta.get(id);
    if (m) return m;
    return { gsisId: null, name: id, position: /^[A-Za-z]+$/.test(id) ? "DEF" : "" };
  };
  const gsisIds = ids
    .map((id) => infoOf(id))
    .filter((i) => i.gsisId && i.position !== "K" && i.position !== "DEF")
    .map((i) => i.gsisId as string);
  const [lines, snaps] = await Promise.all([db.getStatLines(season, week, gsisIds), db.getSnapPct(season, week, gsisIds)]);

  const reviews: PlayerReview[] = ids.map((id) => {
    const info = infoOf(id);
    const total = points[id] ?? 0;
    const base = { sleeperId: id, name: info.name, position: info.position, isStarter: starters.has(id), total };
    if (info.position === "K" || info.position === "DEF" || !info.gsisId) {
      return { ...base, status: "no_breakdown" as const, advanced: NO_ADV };
    }
    const playLines = lines.get(info.gsisId) ?? [];
    if (playLines.length === 0 && total !== 0) {
      return { ...base, status: "processing" as const, advanced: NO_ADV };
    }
    const breakdown = breakdownPlayer(playLines, league.scoringSettings, total);
    const touches = breakdown.plays.filter(isTouch);
    const epas = breakdown.plays.map((p) => p.epa).filter((e): e is number => e != null);
    const snap = snaps.get(info.gsisId);
    const verdict = verdictFor(breakdown);
    return {
      ...base,
      status: "ok" as const,
      breakdown,
      ...(verdict ? { verdict } : {}),
      advanced: {
        epaTotal: epas.length ? round2(epas.reduce((s, e) => s + e, 0)) : null,
        snapPct: snap == null ? null : round1(snap * 100),
        touches: touches.length,
        redZoneTouches: touches.filter((p) => p.yardline100 != null && p.yardline100 <= RED_ZONE).length,
      },
    };
  });

  // Starters first in roster slot order; bench in roster order.
  const slot = new Map(roster.starters.map((id, i) => [id, i]));
  const ordered = [
    ...reviews.filter((r) => r.isStarter).sort((a, b) => (slot.get(a.sleeperId) ?? 0) - (slot.get(b.sleeperId) ?? 0)),
    ...reviews.filter((r) => !r.isStarter),
  ];
  return { kind: "ok", team: ordered };
}
