/**
 * The week the picker opens: the newest week the pipeline has loaded for the season, capped at
 * Sleeper's current week. With nothing loaded, fall back to the week before Sleeper's. Never < 1.
 */
export function pickDefaultWeek(latestLoaded: number | null, sleeperWeek: number): number {
  const w = latestLoaded == null ? sleeperWeek - 1 : Math.min(latestLoaded, sleeperWeek);
  return Math.max(1, w);
}
