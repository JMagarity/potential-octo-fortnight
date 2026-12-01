import postgres from "postgres";
import type { StatLine } from "./scoring";

let client: ReturnType<typeof postgres> | undefined;

/** Lazily created so importing this module never requires DATABASE_URL. */
function sql(): ReturnType<typeof postgres> {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = postgres(url, { max: 5 });
  }
  return client;
}

export async function getStatLines(season: number, week: number, gsisIds: string[]): Promise<Map<string, StatLine[]>> {
  const out = new Map<string, StatLine[]>();
  if (gsisIds.length === 0) return out;
  const rows = await sql()`
    SELECT game_id, play_id, gsis_id, qtr, clock, description, yardline_100, epa, yac, stats
    FROM stat_lines
    WHERE season = ${season} AND week = ${week} AND gsis_id IN ${sql()(gsisIds)}
    ORDER BY game_id, qtr, play_id`;
  for (const r of rows) {
    const list = out.get(r.gsis_id) ?? [];
    list.push({
      gameId: r.game_id,
      playId: Number(r.play_id),
      qtr: r.qtr,
      clock: r.clock,
      description: r.description ?? "",
      yardline100: r.yardline_100,
      epa: r.epa,
      yac: r.yac,
      stats: r.stats,
    });
    out.set(r.gsis_id, list);
  }
  return out;
}

export async function getPlayerIds(
  sleeperIds: string[],
): Promise<Map<string, { gsisId: string | null; name: string; position: string }>> {
  const out = new Map<string, { gsisId: string | null; name: string; position: string }>();
  if (sleeperIds.length === 0) return out;
  const rows = await sql()`
    SELECT sleeper_id, gsis_id, name, position FROM player_ids WHERE sleeper_id IN ${sql()(sleeperIds)}`;
  for (const r of rows) {
    out.set(r.sleeper_id, { gsisId: r.gsis_id, name: r.name ?? r.sleeper_id, position: r.position ?? "" });
  }
  return out;
}

/** offense_pct is stored as a 0..1 fraction; returned as-is. */
export async function getSnapPct(season: number, week: number, gsisIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (gsisIds.length === 0) return out;
  const rows = await sql()`
    SELECT gsis_id, offense_pct FROM snap_counts
    WHERE season = ${season} AND week = ${week} AND gsis_id IN ${sql()(gsisIds)}`;
  for (const r of rows) if (r.offense_pct != null) out.set(r.gsis_id, Number(r.offense_pct));
  return out;
}

/** Sums every stat key over all players at each position for weeks 1..throughWeek. One position per gsis_id, so duplicate player_ids rows can't double count. */
export async function getPositionStatTotals(
  season: number,
  throughWeek: number,
  positions: string[],
): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  if (positions.length === 0) return out;
  const rows = await sql()`
    SELECT p.position, kv.key, sum(kv.value::numeric) AS total
    FROM stat_lines s
    JOIN (SELECT DISTINCT ON (gsis_id) gsis_id, position FROM player_ids WHERE gsis_id IS NOT NULL ORDER BY gsis_id, sleeper_id) p
      ON p.gsis_id = s.gsis_id
    CROSS JOIN LATERAL jsonb_each_text(s.stats) AS kv
    WHERE s.season = ${season} AND s.week <= ${throughWeek} AND p.position IN ${sql()(positions)}
    GROUP BY p.position, kv.key`;
  for (const r of rows) {
    const totals = out.get(r.position) ?? {};
    totals[r.key] = Number(r.total);
    out.set(r.position, totals);
  }
  return out;
}

/** Newest week with any game in games_loaded for the season, or null when none is loaded. */
export async function latestLoadedWeek(season: number): Promise<number | null> {
  const rows = await sql()`SELECT max(week) AS week FROM games_loaded WHERE season = ${season}`;
  const w = rows[0]?.week;
  return w == null ? null : Number(w);
}

/** Close the pool (tests and scripts). */
export async function closeDb(): Promise<void> {
  if (client) await client.end();
  client = undefined;
}
