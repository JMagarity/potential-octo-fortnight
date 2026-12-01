import { scorePlay } from "./scoring";

/** A carry (rush_att, so 0-yard carries count) or a catch. Targets alone are not touches. */
export const isTouch = (p: { stats: Record<string, number> }): boolean => (p.stats.rush_att ?? 0) > 0 || (p.stats.rec ?? 0) > 0;

/** QB: dropbacks-ish (pass_att + rush_att). Every other position: rush_att + rec_tgt. */
export function opportunitiesOf(stats: Record<string, number>, position: string): number {
  const rush = stats.rush_att ?? 0;
  return position === "QB" ? (stats.pass_att ?? 0) + rush : rush + (stats.rec_tgt ?? 0);
}

/** Points per opportunity to 2 dp; null when there were no opportunities. */
export function perOpportunity(points: number, opportunities: number): number | null {
  if (opportunities <= 0) return null;
  return Math.round((points / opportunities + Number.EPSILON) * 100) / 100;
}

/** Season-to-date position average, scored with the league's settings. */
export function positionPointsPerOpp(
  totals: Record<string, number>,
  settings: Record<string, number>,
  position: string,
): number | null {
  return perOpportunity(scorePlay(totals, settings), opportunitiesOf(totals, position));
}
