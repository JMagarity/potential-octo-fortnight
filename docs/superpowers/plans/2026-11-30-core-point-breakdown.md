# Core Point Breakdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app where someone enters a Sleeper username, picks a league and week, and sees every rostered player's fantasy points broken down play by play, scored with that league's settings, with advanced stats and a verdict.

**Architecture:** A scheduled Python pipeline turns nflverse play-by-play into per-player, per-play stat lines keyed by **Sleeper scoring keys** (`rush_yd`, `rec`, `pass_td`, …) and loads them into Postgres. A Next.js app fetches the user's league from the Sleeper API, applies the league's `scoring_settings` to those stat lines (points = Σ stat × setting), reconciles against Sleeper's official matchup points, and renders the review. Clips (Remotion) and launch hardening are covered in Plan 2.

**Tech Stack:** Python 3.12, `nflreadpy`, `polars`, `psycopg`, `pytest`; Next.js 15 (App Router, TypeScript), `postgres` (porsager), `vitest`, Tailwind; Postgres (Neon); GitHub Actions cron.

**Spec:** `docs/specs/2026-11-30-fantasy-point-breakdown-design.md`

## Global Constraints

- Sleeper only; read-only public API at `https://api.sleeper.app/v1`. No user accounts; identity is the public Sleeper username.
- Points must use the league's own `scoring_settings`. The displayed player total is always Sleeper's official `players_points`; any gap from our play-level sum is shown as a labeled adjustment, never hidden.
- No replays or invented player movement anywhere in the UI.
- Mobile-first; the team review must be readable on a 390px-wide screen.
- Verdicts are rule-based thresholds, not ML. "TD-dependent" = >50% of points from TDs and most TDs started inside the 5.
- Running cost must fit the spec's ≈$100/month in-season budget (this plan adds only Vercel + Neon free/low tier).

## Review Focus

1. **Week not yet in nflverse data** (e.g. Monday-night game, data lag): show "Breakdown still processing for this game", not zero points. → test in Task 5.
2. **Kickers and team defenses (K/DEF)**: show Sleeper's total with a "breakdown not available yet" note, not 0 or a crash. → test in Task 5.
3. **Play-sum ≠ Sleeper total** (stat corrections, unmodeled categories such as yardage bonuses or return TDs): show Sleeper total plus an "Other / adjustments" line for the difference. → tests in Tasks 3 and 5.
4. **One play credits several players** (QB pass TD + receiver rec TD; 2-pt conversions; lost fumble by a different player than the ball carrier): every involved player gets their own stat line. → tests in Task 1.
5. **Bad username / no NFL leagues this season / Sleeper down**: a friendly message on the page, not an error screen. → tests in Tasks 4 and 6.

---

### Task 1: Play-by-play → per-player stat lines (Python)

**Files:**
- Create: `pipeline/pyproject.toml`, `pipeline/snap_pipeline/__init__.py`, `pipeline/snap_pipeline/extract.py`
- Test: `pipeline/tests/test_extract.py`, `pipeline/tests/fixtures/pbp_sample.parquet` (a few hand-built rows)

**Interfaces:**
- Produces: `extract_stat_lines(pbp: pl.DataFrame) -> pl.DataFrame` with columns `season:int, week:int, game_id:str, play_id:int, gsis_id:str, qtr:int, clock:str, desc:str, yardline_100:int|None, epa:float|None, yac:float|None, stats:struct(str→float)`, one row per (play, player) with non-empty stats. Stat keys are Sleeper keys: `pass_yd, pass_td, pass_int, pass_2pt, rush_yd, rush_td, rush_2pt, rec, rec_yd, rec_td, rec_2pt, fum_lost`.

- [ ] **Step 1: Write failing tests**

```python
def test_pass_td_credits_passer_and_receiver(sample):
    out = extract_stat_lines(sample.filter(pl.col("play_id") == 101))
    qb = out.filter(pl.col("gsis_id") == "QB1").row(0, named=True)["stats"]
    wr = out.filter(pl.col("gsis_id") == "WR1").row(0, named=True)["stats"]
    assert qb["pass_yd"] == 12 and qb["pass_td"] == 1
    assert wr["rec"] == 1 and wr["rec_yd"] == 12 and wr["rec_td"] == 1

def test_one_yard_rush_td_keeps_yardline(sample):
    row = extract_stat_lines(sample.filter(pl.col("play_id") == 102)).row(0, named=True)
    assert row["yardline_100"] == 1 and row["stats"]["rush_td"] == 1

def test_two_point_rush_conversion(sample):        # play 103
    assert extract_stat_lines(...)["stats"][0]["rush_2pt"] == 1

def test_fumble_lost_credits_fumbler_not_rusher(sample):  # play 104: RB1 rushes, WR2 recorded as fumbled_1_player_id, fumble_lost=1
    out = extract_stat_lines(sample.filter(pl.col("play_id") == 104))
    assert out.filter(pl.col("gsis_id") == "WR2")["stats"][0]["fum_lost"] == 1

def test_no_play_rows_dropped(sample):             # play_type "no_play"/penalty-nullified -> no lines
    assert extract_stat_lines(sample.filter(pl.col("play_id") == 105)).height == 0
```

- [ ] **Step 2: Run `cd pipeline && pytest tests/test_extract.py -v`** — expect FAIL (import error).
- [ ] **Step 3: Implement `extract_stat_lines`** using nflverse columns `passer_player_id, receiver_player_id, rusher_player_id, passing_yards, receiving_yards, rushing_yards, complete_pass, pass_touchdown, rush_touchdown, interception, two_point_conv_result, fumble_lost, fumbled_1_player_id`. Skip rows where `play_type` is null or `"no_play"`.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `feat(pipeline): extract per-player stat lines keyed by Sleeper scoring keys`

### Task 2: Load into Postgres + player ID map + scheduled job

**Files:**
- Create: `db/schema.sql`, `pipeline/snap_pipeline/load.py`, `pipeline/snap_pipeline/run.py`, `.github/workflows/pipeline.yml`
- Test: `pipeline/tests/test_load.py` (uses a throwaway Postgres via `pytest-postgresql` or a `DATABASE_URL` test DB)

**Interfaces:**
- Consumes: `extract_stat_lines` (Task 1).
- Produces tables:
  - `stat_lines(season, week, game_id, play_id, gsis_id, qtr, clock, description, yardline_100, epa, yac, stats jsonb, PRIMARY KEY(game_id, play_id, gsis_id))`
  - `player_ids(sleeper_id text PRIMARY KEY, gsis_id text, name text, position text)` from nflverse `ff_playerids`
  - `games_loaded(game_id PRIMARY KEY, season, week, loaded_at timestamptz)`
  - `snap_counts(season, week, gsis_id, offense_pct real, PRIMARY KEY(season, week, gsis_id))`
- `run.py` CLI: `python -m snap_pipeline.run --season 2026 [--week N]` (default: current week).

- [ ] **Step 1: Write failing tests** — `test_upsert_is_idempotent` (load same week twice → same row count), `test_games_loaded_records_each_game`, `test_player_ids_maps_sleeper_to_gsis` (fixture row `sleeper_id="4866" → gsis_id="00-0036223"` round-trips).
- [ ] **Step 2: Run** `pytest tests/test_load.py -v` — expect FAIL.
- [ ] **Step 3: Implement** `load_week(conn, season:int, week:int) -> int` (rows written; upsert on PK, replaces a game's rows in one transaction) and `load_player_ids(conn) -> int`; `run.py` wires `nflreadpy.load_pbp`, `load_snap_counts`, `load_ff_playerids`.
- [ ] **Step 4: Run tests** — expect PASS. Then run against Neon for the latest completed 2026 week and check `SELECT count(*) FROM stat_lines WHERE week = <w>` is in the thousands.
- [ ] **Step 5: Workflow** — `pipeline.yml` cron `0 9,15 * * 2,3` and `0 9 * * 1,5` UTC (after Sunday/Monday/Thursday slates), secret `DATABASE_URL`.
- [ ] **Step 6: Commit** `feat(pipeline): load stat lines, player ids, snap counts on a schedule`

### Task 3: Scoring engine (TypeScript)

**Files:**
- Create: `web/` (Next.js scaffold with Tailwind + vitest), `web/lib/scoring.ts`
- Test: `web/lib/scoring.test.ts`

**Interfaces:**
- Produces:
  - `type StatLine = { gameId: string; playId: number; qtr: number; clock: string; description: string; yardline100: number | null; epa: number | null; yac: number | null; stats: Record<string, number> }`
  - `scorePlay(stats: Record<string, number>, settings: Record<string, number>): number` (Σ stat × setting; unknown keys score 0)
  - `type PointSource = "td" | "yards" | "receptions" | "other"`
  - `breakdownPlayer(lines: StatLine[], settings, officialTotal: number): { plays: (StatLine & { points: number })[]; bySource: Record<PointSource, number>; playSum: number; adjustment: number; total: number }` where `total = officialTotal`, `adjustment = officialTotal - playSum` (rounded to 2 dp).

- [ ] **Step 1: Write failing tests**

```ts
const PPR = { rec: 1, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6, pass_yd: 0.04, pass_td: 4, pass_int: -1, fum_lost: -2, rush_2pt: 2 };
test("full PPR receiving TD", () => expect(scorePlay({ rec: 1, rec_yd: 12, rec_td: 1 }, PPR)).toBeCloseTo(8.2));
test("half PPR changes reception value", () => expect(scorePlay({ rec: 1 }, { ...PPR, rec: 0.5 })).toBe(0.5));
test("three 1-yd TDs are TD-sourced", () => {
  const lines = [1, 2, 3].map(i => line({ playId: i, yardline100: 1, stats: { rush_yd: 1, rush_td: 1 } }));
  const b = breakdownPlayer(lines, PPR, 18.3);
  expect(b.bySource.td).toBe(18); expect(b.bySource.yards).toBeCloseTo(0.3); expect(b.adjustment).toBe(0);
});
test("gap from Sleeper total becomes adjustment, total stays official", () => {
  const b = breakdownPlayer([line({ stats: { rush_yd: 100 } })], { ...PPR, bonus_rush_yd_100: 3 }, 13);
  expect(b.playSum).toBe(10); expect(b.adjustment).toBe(3); expect(b.total).toBe(13);
});
```

- [ ] **Step 2: Run** `cd web && npx vitest run lib/scoring.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** Source mapping: keys ending `_td` → `td`; `_yd` → `yards`; `rec` → `receptions`; everything else (2pt, int, fum_lost) → `other`.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `feat(web): league-aware scoring and per-player breakdown`

### Task 4: Sleeper client

**Files:**
- Create: `web/lib/sleeper.ts`
- Test: `web/lib/sleeper.test.ts` (mocked `fetch`)

**Interfaces:**
- Produces:
  - `getUser(username: string): Promise<{ userId: string; displayName: string } | null>` (null on 404 / empty body)
  - `getLeagues(userId: string, season: number): Promise<{ leagueId: string; name: string }[]>`
  - `getLeague(leagueId: string): Promise<{ name: string; scoringSettings: Record<string, number> }>`
  - `getUserRoster(leagueId: string, userId: string): Promise<{ rosterId: number; starters: string[]; players: string[] } | null>`
  - `getMatchupPoints(leagueId: string, week: number, rosterId: number): Promise<Record<string, number>>` (sleeper player id → official points)
  - `getCurrentWeek(): Promise<{ season: number; week: number }>` from `/state/nfl`
  - `class SleeperUnavailableError extends Error` thrown on 5xx / network failure.
- All calls use `fetch(url, { next: { revalidate } })`: 3600s for user/leagues/league, 300s for rosters/matchups.

- [ ] **Step 1: Write failing tests** — `unknown username returns null`, `user with no NFL leagues returns []`, `5xx throws SleeperUnavailableError`, `matchup points keyed by player id for the user's roster only`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(web): Sleeper API client`

### Task 5: Team review assembly + verdicts

**Files:**
- Create: `web/lib/db.ts`, `web/lib/verdict.ts`, `web/lib/review.ts`
- Test: `web/lib/verdict.test.ts`, `web/lib/review.test.ts` (db and Sleeper mocked)

**Interfaces:**
- Consumes: Task 3 `breakdownPlayer`, Task 4 client, tables from Task 2.
- Produces:
  - `db.getStatLines(season: number, week: number, gsisIds: string[]): Promise<Map<string, StatLine[]>>`, `db.getPlayerIds(sleeperIds: string[]): Promise<Map<string, { gsisId: string | null; name: string; position: string }>>`, `db.gamesLoaded(season, week): Promise<Set<string>>`, `db.getSnapPct(season, week, gsisIds): Promise<Map<string, number>>`
  - `type Verdict = "TD-dependent" | "Big-play driven" | "Volume, no luck" | "Efficient" | "Quiet day"`
  - `verdictFor(b: ReturnType<typeof breakdownPlayer>): Verdict | null`
  - `type PlayerReview = { sleeperId; name; position; isStarter: boolean; total: number; status: "ok" | "processing" | "no_breakdown"; breakdown?: …; verdict?: Verdict; advanced: { epaTotal: number | null; snapPct: number | null; touches: number; redZoneTouches: number } }`
  - `buildTeamReview(username: string, leagueId: string, week: number): Promise<{ kind: "ok"; team: PlayerReview[] } | { kind: "user_not_found" } | { kind: "sleeper_down" }>`

Verdict rules (checked in order; thresholds are constants in `verdict.ts`):
- `TD-dependent`: td points > 50% of playSum AND more than half of TD plays have `yardline100 <= 5`.
- `Big-play driven`: one play ≥ 40% of playSum and that play gained ≥ 20 yards.
- `Volume, no luck`: ≥ 15 touches and 0 TDs.
- `Efficient`: EPA total ≥ 3.
- `Quiet day`: total < 5. Otherwise `null`.

- [ ] **Step 1: Write failing tests** — one per verdict rule (including the Chris Rodriguez case: three TDs from the 1 → `TD-dependent`); `player whose game isn't in games_loaded gets status "processing" and Sleeper total`; `K and DEF get status "no_breakdown" with Sleeper total`; `player with no gsis mapping gets "no_breakdown"`; `starters ordered before bench`; `unknown user → user_not_found`; `SleeperUnavailableError → sleeper_down`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement** (red zone = `yardline100 <= 20`; touches = plays with `rush_yd` or `rec` keys).
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(web): team review assembly and verdict rules`

### Task 6: Pages (mobile-first UI)

**Files:**
- Create: `web/app/page.tsx` (landing + username form), `web/app/u/[username]/page.tsx` (league + week picker), `web/app/u/[username]/[leagueId]/[week]/page.tsx` (team review), `web/app/u/[username]/[leagueId]/[week]/[playerId]/page.tsx` (player detail), `web/components/PlayerRow.tsx`, `web/components/SourceBar.tsx`, `web/components/PlayList.tsx`, `web/components/EmptyState.tsx`
- Test: `web/e2e/review.spec.ts` (Playwright, Sleeper + db mocked via MSW/fixtures, 390×844 viewport)

**Interfaces:**
- Consumes: `buildTeamReview`, `getUser`, `getLeagues`, `getCurrentWeek`.

Copy fixed by the spec: landing line "See where every fantasy point came from." Play rows read `Q3 · 1-yd rush TD from the 1 · +6.1` (quarter · description-derived summary · points). Adjustment row label: "Other / adjustments". Processing note: "Breakdown still processing for this game". K/DEF note: "Breakdown not available yet".

- [ ] **Step 1: Write failing e2e tests** — `username → league list → defaults to latest completed week`, `team page lists starters then bench with verdict chips and source bars`, `player page shows play list with EPA and adjustment row when non-zero`, `unknown username shows "We couldn't find that Sleeper user"`, `Sleeper down shows "Sleeper isn't responding — try again in a minute"`, `no horizontal scroll at 390px`.
- [ ] **Step 2: Run** `npx playwright test` — expect FAIL.
- [ ] **Step 3: Implement** pages as server components; follow the frontend-design skill for visual direction.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Manual check** against Joey's real Sleeper league for the latest completed week: every player's displayed total equals the Sleeper app.
- [ ] **Step 6: Commit** `feat(web): landing, picker, team review and player detail pages`

### Task 7: Deploy

**Files:**
- Create: `web/.env.example` (`DATABASE_URL=`), `README.md` (setup, pipeline, deploy)

- [ ] **Step 1:** Create Neon database, apply `db/schema.sql`, run the pipeline for all completed 2026 weeks.
- [ ] **Step 2:** Deploy `web/` to Vercel (Pro), set `DATABASE_URL`.
- [ ] **Step 3: Verify** the production URL with Joey's username: review loads in < 3s on mobile, totals match Sleeper.
- [ ] **Step 4: Commit** `docs: setup and deploy`

---

**Plan 2 (next):** Remotion clips via Lambda with per-team-week caching, daily render cap and static-image fallback; AWS budget alert; email capture; rate-limit and caching hardening for public launch; Remotion license check.
