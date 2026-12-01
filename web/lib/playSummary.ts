export type SummaryPlay = {
  qtr: number;
  description: string;
  yardline100: number | null;
  stats: Record<string, number>;
  points: number;
};

const MAX_FALLBACK = 48;

const r1 = (n: number) => Math.round(n * 10) / 10;

export function formatPoints(points: number): string {
  const v = r1(points);
  const abs = Math.abs(v).toFixed(1);
  return v < 0 ? `−${abs}` : `+${abs}`;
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
