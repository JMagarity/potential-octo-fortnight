// Runs db.ts against a real Postgres. Skipped unless TEST_DATABASE_URL is set (see pipeline/README.md).
import { readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const schema = `t_web_${Math.random().toString(36).slice(2, 10)}`;

describe.skipIf(!url)("db.ts against Postgres", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("./db");

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.unsafe(`SET search_path TO ${schema}`);
    await admin.unsafe(readFileSync(path.resolve(import.meta.dirname, "../../db/schema.sql"), "utf8"));
    await admin.unsafe(`
      INSERT INTO player_ids (sleeper_id, gsis_id, name, position) VALUES
        ('4866', '00-0036223', 'Saquon Barkley', 'RB'),
        ('9999', NULL, 'Undrafted Rookie', 'WR'),
        ('1111', '00-0011111', 'Wide Guy', 'WR'),
        ('2222', '00-0022222', 'Other Wide', 'WR'),
        ('3333', '00-0033333', 'Signal Caller', 'QB'),
        ('3334', '00-0033333', 'Signal Caller (dup id)', 'QB');
      INSERT INTO stat_lines (season, week, game_id, play_id, gsis_id, qtr, clock, description, yardline_100, epa, yac, stats) VALUES
        (2026, 11, '2026_11_PHI_DAL', 300, '00-0036223', 2, '13:12', 'S.Barkley right end for 62 yards, TOUCHDOWN', 62, 5.6, NULL, '{"rush_att": 1, "rush_yd": 62, "rush_td": 1}'),
        (2026, 11, '2026_11_PHI_DAL', 120, '00-0036223', 1, '9:50', 'S.Barkley left tackle for 8 yards', 42, 0.1, NULL, '{"rush_att": 1, "rush_yd": 8}'),
        (2026, 11, '2026_11_PHI_DAL', 1500, '00-0036223', 4, '2:00', 'pass to S.Barkley for 6 yards', 48, NULL, 4.5, '{"rec": 1, "rec_tgt": 1, "rec_yd": 6}'),
        (2026, 10, '2026_10_PHI_NYG', 50, '00-0036223', 1, '10:00', 'other week', 50, 0.2, NULL, '{"rush_att": 1, "rush_yd": 3}'),
        (2026, 10, '2026_10_X', 1, '00-0011111', 1, '9:00', 'a', 20, 0.1, NULL, '{"rec": 1, "rec_tgt": 1, "rec_yd": 10}'),
        (2026, 11, '2026_11_X', 2, '00-0011111', 1, '8:00', 'b', 20, 0.1, NULL, '{"rec_tgt": 1}'),
        (2026, 11, '2026_11_X', 3, '00-0022222', 1, '7:00', 'c', 20, 0.1, NULL, '{"rec": 1, "rec_tgt": 1, "rec_yd": 5}'),
        (2026, 12, '2026_12_X', 4, '00-0011111', 1, '6:00', 'later', 20, 0.1, NULL, '{"rec": 1, "rec_tgt": 1, "rec_yd": 99}'),
        (2026, 11, '2026_11_X', 5, '00-0033333', 1, '5:00', 'd', 20, 0.1, NULL, '{"pass_att": 1, "pass_cmp": 1, "pass_yd": 12}');
      INSERT INTO snap_counts (season, week, gsis_id, offense_pct) VALUES (2026, 11, '00-0036223', 0.714);
      INSERT INTO games_loaded (game_id, season, week) VALUES
        ('2025_18_AAA_BBB', 2025, 18), ('2026_10_PHI_NYG', 2026, 10), ('2026_11_PHI_DAL', 2026, 11);
    `);
    const sep = url!.includes("?") ? "&" : "?";
    process.env.DATABASE_URL = `${url}${sep}search_path=${schema}`;
    db = await import("./db");
  });

  afterAll(async () => {
    try {
      await db?.closeDb();
    } finally {
      await admin?.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin?.end();
    }
  });

  test("getStatLines returns typed rows for the week, ordered by quarter then play", async () => {
    const m = await db.getStatLines(2026, 11, ["00-0036223", "nobody"]);
    expect([...m.keys()]).toEqual(["00-0036223"]);
    const rows = m.get("00-0036223")!;
    expect(rows.map((r) => r.playId)).toEqual([120, 300, 1500]);
    expect(rows[1]).toEqual({
      gameId: "2026_11_PHI_DAL",
      playId: 300,
      qtr: 2,
      clock: "13:12",
      description: "S.Barkley right end for 62 yards, TOUCHDOWN",
      yardline100: 62,
      epa: 5.6,
      yac: null,
      stats: { rush_att: 1, rush_yd: 62, rush_td: 1 },
    });
    expect(rows[2].epa).toBeNull();
    expect(rows[2].yac).toBe(4.5);
    expect(await db.getStatLines(2026, 11, [])).toEqual(new Map());
  });

  test("getPlayerIds maps sleeper ids, including players without a gsis_id", async () => {
    const m = await db.getPlayerIds(["4866", "9999", "missing"]);
    expect(m.get("4866")).toEqual({ gsisId: "00-0036223", name: "Saquon Barkley", position: "RB" });
    expect(m.get("9999")).toEqual({ gsisId: null, name: "Undrafted Rookie", position: "WR" });
    expect(m.has("missing")).toBe(false);
  });

  test("getSnapPct returns the 0..1 fraction", async () => {
    const m = await db.getSnapPct(2026, 11, ["00-0036223"]);
    expect(m.get("00-0036223")).toBeCloseTo(0.714, 5);
    expect((await db.getSnapPct(2026, 10, ["00-0036223"])).size).toBe(0);
  });

  test("getPositionStatTotals sums every stat key by position through the week", async () => {
    const m = await db.getPositionStatTotals(2026, 11, ["WR", "QB", "TE"]);
    expect(m.get("WR")).toEqual({ rec: 2, rec_tgt: 3, rec_yd: 15 });
    expect(m.get("QB")).toEqual({ pass_att: 1, pass_cmp: 1, pass_yd: 12 });
    expect(m.has("TE")).toBe(false);
    expect(await db.getPositionStatTotals(2026, 11, [])).toEqual(new Map());
  });

  test("latestLoadedWeek is the newest week in games_loaded for that season", async () => {
    expect(await db.latestLoadedWeek(2026)).toBe(11);
    expect(await db.latestLoadedWeek(2025)).toBe(18);
    expect(await db.latestLoadedWeek(2027)).toBeNull();
  });
});
