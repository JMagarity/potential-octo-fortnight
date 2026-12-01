export type SummaryPlay = {
  qtr: number;
  description: string;
  yardline100: number | null;
  stats: Record<string, number>;
  points: number;
};

const MAX_FALLBACK = 48;

const r2 = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;

/** |n| with 1 decimal, or 2 when it isn't a multiple of 0.1 (0.04/pass-yd scoring), so rows sum exactly. */
function magnitude(n: number): string {
  const v = Math.abs(r2(n));
  const tenths = Math.round(v * 100) % 10 === 0;
  return v.toFixed(tenths ? 1 : 2);
}

export function formatPoints(points: number): string {
  return `${r2(points) < 0 ? "−" : "+"}${magnitude(points)}`;
}

/** Unsigned (minus only when negative) total with the same precision rule as formatPoints. */
export function formatTotal(points: number): string {
  return `${r2(points) < 0 ? "−" : ""}${magnitude(points)}`;
}

export type SourceKey = "td" | "yards" | "receptions" | "other";

/**
 * Legend values for the source bar, rounded to cents. "Other" is computed from the rounded
 * TD/yards/catches values and Sleeper's total, so the legend always sums to the total shown
 * (any gap to Sleeper lands in Other). Zero segments are dropped.
 */
export function legendValues(
  bySource: Record<SourceKey, number>,
  total: number,
): { key: SourceKey; value: number }[] {
  const td = r2(bySource.td);
  const yards = r2(bySource.yards);
  const receptions = r2(bySource.receptions);
  const other = r2(r2(total) - td - yards - receptions);
  return (
    [
      { key: "td", value: td },
      { key: "yards", value: yards },
      { key: "receptions", value: receptions },
      { key: "other", value: other },
    ] as { key: SourceKey; value: number }[]
  ).filter((x) => x.value !== 0);
}

const has = (s: Record<string, number>, k: string) => (s[k] ?? 0) > 0;

export function playSummary(p: SummaryPlay): string {
  const s = p.stats;
  const parts: string[] = [];
  const from = p.yardline100 != null && p.yardline100 <= 10 ? ` from the ${p.yardline100}` : "";

  if (has(s, "rush_td")) parts.push(`${s.rush_yd ?? 0}-yd rush TD${from}`);
  else if (has(s, "rec_td")) parts.push(`${s.rec_yd ?? 0}-yd TD catch${from}`);
  else if (has(s, "pass_td")) parts.push(`${s.pass_yd ?? 0}-yd TD pass${from}`);
  else if (has(s, "rush_2pt")) parts.push("2-pt rush");
  else if (has(s, "rec_2pt")) parts.push("2-pt catch");
  else if (has(s, "pass_2pt")) parts.push("2-pt pass");
  else if (has(s, "pass_int")) parts.push("Interception");
  else if ("rush_yd" in s || has(s, "rush_att")) parts.push(`${s.rush_yd ?? 0}-yd rush`);
  else if (has(s, "rec")) parts.push(`${s.rec_yd ?? 0}-yd catch`);
  else if ("pass_yd" in s || has(s, "pass_cmp")) parts.push(`${s.pass_yd ?? 0}-yd pass`);
  else if (has(s, "pass_inc") || has(s, "pass_att")) parts.push("Incomplete pass");
  else if (has(s, "rec_tgt")) parts.push("Incomplete target");

  if (has(s, "fum_lost")) parts.push(parts.length ? "fumble lost" : "Fumble lost");
  if (parts.length) return parts.join(", ");

  const d = p.description.trim();
  return d.length > MAX_FALLBACK ? `${d.slice(0, MAX_FALLBACK - 1).trimEnd()}…` : d;
}

/** Plays that moved the score. 0-point plays (0-yard carries, incomplete targets) still count as touches elsewhere. */
export function scoringPlays<T extends { points: number }>(plays: T[]): T[] {
  return plays.filter((p) => p.points !== 0);
}

export function quarterLabel(qtr: number): string {
  return qtr >= 5 ? "OT" : `Q${qtr}`;
}

export function formatPlayRow(p: SummaryPlay): string {
  return `${quarterLabel(p.qtr)} · ${playSummary(p)} · ${formatPoints(p.points)}`;
}
