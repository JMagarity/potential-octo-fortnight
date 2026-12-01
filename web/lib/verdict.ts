import type { breakdownPlayer } from "./scoring";

export type Verdict = "TD-dependent" | "Big-play driven" | "Volume, no luck" | "Efficient" | "Quiet day";

export const VERDICT_THRESHOLDS = {
  tdShareOfPlaySum: 0.5, // TD points must exceed this share of playSum
  tdInsideYardline: 5, // "inside the 5"
  bigPlayShare: 0.4, // one play >= this share of playSum
  bigPlayYards: 20,
  volumeTouches: 15,
  efficientEpa: 3,
  quietTotal: 5,
} as const;

type Breakdown = ReturnType<typeof breakdownPlayer>;
type Play = Breakdown["plays"][number];

/** A carry (rush_att, so 0-yard carries count) or a catch. Targets alone are not touches. */
export const isTouch = (p: { stats: Record<string, number> }): boolean => (p.stats.rush_att ?? 0) > 0 || (p.stats.rec ?? 0) > 0;
export const isTdPlay = (p: Play): boolean => Object.entries(p.stats).some(([k, v]) => k.endsWith("_td") && v > 0);
const gainOf = (p: Play): number => Math.max(p.stats.rush_yd ?? 0, p.stats.rec_yd ?? 0, p.stats.pass_yd ?? 0);

export function verdictFor(b: Breakdown): Verdict | null {
  if (b.plays.length === 0) return null;
  const T = VERDICT_THRESHOLDS;
  const tdPlays = b.plays.filter(isTdPlay);

  if (b.playSum > 0 && b.bySource.td > T.tdShareOfPlaySum * b.playSum && tdPlays.length > 0) {
    const close = tdPlays.filter((p) => p.yardline100 != null && p.yardline100 <= T.tdInsideYardline).length;
    if (close > tdPlays.length / 2) return "TD-dependent";
  }

  if (b.playSum > 0) {
    const best = b.plays.reduce((a, p) => (p.points > a.points ? p : a));
    if (best.points >= T.bigPlayShare * b.playSum && gainOf(best) >= T.bigPlayYards) return "Big-play driven";
  }

  const touches = b.plays.filter(isTouch).length;
  if (touches >= T.volumeTouches && tdPlays.length === 0) return "Volume, no luck";

  const epa = b.plays.reduce((s, p) => s + (p.epa ?? 0), 0);
  if (epa >= T.efficientEpa) return "Efficient";

  if (b.total < T.quietTotal) return "Quiet day";
  return null;
}
