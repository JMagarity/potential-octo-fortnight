export type SummaryPlay = {
  qtr: number;
  description: string;
  yardline100: number | null;
  stats: Record<string, number>;
  points: number;
  epa?: number | null;
};

const MAX_FALLBACK = 48;
/** Keeps a number and its unit on one line when a row wraps. */
const NBSP = "\u00a0";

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
  else if (has(s, "pass_sack")) {
    const yd = s.pass_sack_yd ?? 0;
    parts.push(yd !== 0 ? `Sacked, ${yd < 0 ? "−" : "+"}${Math.abs(yd)}${NBSP}yds` : "Sacked");
  }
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

/** Signed EPA to 1 decimal with a true minus; null when unknown. */
const roundEpa = (epa: number) => Math.round((epa + Math.sign(epa) * Number.EPSILON) * 10) / 10;

export function formatEpa(epa: number | null): string | null {
  if (epa == null) return null;
  const v = roundEpa(epa);
  return `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;
}

/** A play that scored well but created little: muted in the UI, never labelled. EPA is compared as displayed (1 decimal). */
export const LOW_VALUE = { minPoints: 5, maxEpa: 1.0 };

export function isLowValue(p: { points: number; epa: number | null }): boolean {
  return p.epa != null && p.points >= LOW_VALUE.minPoints && roundEpa(p.epa) < LOW_VALUE.maxEpa;
}

export function formatPlayRow(p: SummaryPlay): string {
  const epa = formatEpa(p.epa ?? null);
  return `${quarterLabel(p.qtr)} · ${playSummary(p)} · ${formatPoints(p.points)}${NBSP}pts${epa ? ` · ${epa}${NBSP}EPA` : ""}`;
}

/** A rate to 2 decimals, or an em dash when there is nothing to divide by. */
export const formatRate = (n: number | null): string => (n == null ? "—" : n.toFixed(2));

/** The inputs behind a points-per-opportunity rate: `16.8 pts on 5 opp` (play-level points). */
export const formatPlayInputs = (playPoints: number, opportunities: number): string =>
  `${formatTotal(playPoints)}${NBSP}pts on ${opportunities}${NBSP}opp`;

/** Team-row comparison line: `EPA +2.4 · 2.50 pts/opp (2) · WR avg 1.84`; the (n) is the opportunity count. */
export function formatEfficiency(
  a: { epaTotal: number | null; pointsPerOpp: number | null; positionPointsPerOpp: number | null; opportunities: number },
  position: string,
): string {
  return `EPA${NBSP}${formatEpa(a.epaTotal) ?? "—"} · ${formatRate(a.pointsPerOpp)}${NBSP}pts/opp (${a.opportunities}) · ${position}${NBSP}avg${NBSP}${formatRate(a.positionPointsPerOpp)}`;
}
