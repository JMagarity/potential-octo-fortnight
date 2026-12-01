# Efficiency Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the verdict labels with EPA next to every scoring play, plus points per opportunity compared with the position average.

**Architecture:** A new pure module `web/lib/opportunity.ts` counts opportunities and computes per-opportunity rates. `db.getPositionStatTotals` sums stat keys by position season-to-date. `review.ts` attaches the new numbers, and `verdict.ts` is deleted. The pages render them.

**Tech Stack:** Next.js 15 / TypeScript / vitest / Playwright (existing), Postgres via `postgres`.

**Spec:** `docs/specs/2026-11-30-fantasy-point-breakdown-design.md`, section "Revision 2026-12-01: efficiency, not labels"

## Global Constraints

- No verdict labels anywhere in the UI or in `PlayerReview`.
- Displayed player totals are still Sleeper's official `players_points`; the adjustment line is unchanged.
- Points per opportunity uses play-level points (`breakdown.playSum`) on both sides of the comparison.
- Opportunities: QB = `pass_att + rush_att`; every other breakdown position = `rush_att + rec_tgt`.
- Position average = season-to-date (weeks 1..selected week), all players at that position, scored with the league's `scoring_settings`.
- Play-row format: `Q3 · <summary> · +6.0 pts · +0.6 EPA`. Use `−` for negatives. When EPA is null, omit ` · … EPA`. Points keep the existing 2-decimal-when-needed rule.
- Low-value play: points ≥ 5 and EPA < 1.0, shown with muted styling only, no label.
- Mobile-first at 390px.

## Review Focus

1. **Player with 0 opportunities but points** (e.g. only a 2-pt conversion): pointsPerOpp is `null` and the UI shows "—", not NaN or Infinity. Test in Task 1.
2. **Position with no season data yet** (week 1 before games load): positionPointsPerOpp is `null` and the UI shows "—". Test in Task 1.
3. **QB vs WR opportunity rules** differ, so a QB's average must not be computed with the RB/WR rule. Test in Task 1.
4. **Plays with null EPA** (some nflverse rows): the row omits EPA, and the EPA total ignores them. Test in Task 2 (format) and the existing review test (total).
5. **Low-value styling on negative-point plays** (fumble lost): never flagged, because points < 5. Test in Task 2.

---

### Task 1: Opportunity math, position averages, remove verdicts (lib)

**Files:**
- Create: `web/lib/opportunity.ts`, `web/lib/opportunity.test.ts`
- Modify: `web/lib/db.ts` (+ `web/lib/db.integration.test.ts`), `web/lib/review.ts`, `web/lib/review.test.ts`
- Delete: `web/lib/verdict.ts`, `web/lib/verdict.test.ts` (move `isTouch` into `opportunity.ts`)

**Interfaces:**
- Produces:
  - `opportunitiesOf(stats: Record<string, number>, position: string): number`
  - `isTouch(p: { stats: Record<string, number> }): boolean` (moved unchanged)
  - `perOpportunity(points: number, opportunities: number): number | null` (null when opportunities ≤ 0, else round to 2 dp)
  - `positionPointsPerOpp(totals: Record<string, number>, settings: Record<string, number>, position: string): number | null` (= perOpportunity(Σ totals[k] × settings[k], opportunitiesOf(totals, position)))
  - `db.getPositionStatTotals(season: number, throughWeek: number, positions: string[]): Promise<Map<string, Record<string, number>>>`, which sums every jsonb stat key over `stat_lines` joined to `player_ids` on `gsis_id`, for `week <= throughWeek`, grouped by position
  - `PlayerReview` drops `verdict`; `advanced` becomes `{ epaTotal; snapPct; touches; redZoneTouches; opportunities: number; pointsPerOpp: number | null; positionPointsPerOpp: number | null }` (zeros/nulls in `NO_ADV`)
  - `ReviewDeps.db` adds `getPositionStatTotals`

- [ ] **Step 1: Failing tests.** In `opportunity.test.ts`:
  - `QB opportunities = pass_att + rush_att`: `{pass_att: 30, rush_att: 4, rec_tgt: 0}` → 34
  - `WR opportunities = rush_att + rec_tgt`: `{rec_tgt: 9, rush_att: 1, pass_att: 1}` → 10
  - `zero opportunities → null`: `perOpportunity(2, 0)` → null
  - `position average uses league scoring`: totals `{rec: 100, rec_yd: 1200, rec_tgt: 150}`. PPR settings `{rec: 1, rec_yd: 0.1}` → 1.47; half-PPR `{rec: 0.5, rec_yd: 0.1}` → 1.13
  - `empty totals → null`

  In `review.test.ts`:
  - The ok player gets `opportunities`, `pointsPerOpp` (= playSum / opps) and `positionPointsPerOpp` from mocked totals.
  - No review object has a `verdict` key.
  - A QB and a WR in the same team use different rules.
  - `getPositionStatTotals` is called once with the breakdown positions present and `throughWeek = week`.

  Add an integration case for `getPositionStatTotals` (two positions, two weeks, `week <= throughWeek` respected).
- [ ] **Step 2: Run** `cd web && npx vitest run lib/opportunity.test.ts lib/review.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.** Delete `verdict.ts` and its test.
- [ ] **Step 4: Run** `npm test` (with `TEST_DATABASE_URL` for the integration test), `npx tsc --noEmit` and lint. Expect PASS and clean. (Pages may fail type-check because they still read `verdict`; remove those reads minimally here, and Task 2 does the real UI.)
- [ ] **Step 5: Commit** `feat(web): points per opportunity vs position average; drop verdicts`

### Task 2: Show EPA and per-opportunity comparisons in the UI

**Files:**
- Modify: `web/lib/playSummary.ts` (+ test), `web/components/PlayList.tsx`, `web/components/PlayerRow.tsx`, `web/app/u/[username]/[leagueId]/[week]/[playerId]/page.tsx`, `web/e2e/review.spec.ts`, `web/e2e/fixtures/*`

**Interfaces:**
- Consumes: the Task 1 `PlayerReview.advanced` fields.
- Produces:
  - `formatPlayRow(play): string` → `Q3 · 1-yd rush TD from the 1 · +6.0 pts · +0.6 EPA`
  - `formatEpa(epa: number | null): string | null` (`+0.6`, `−1.2`, or null)
  - `isLowValue(play: { points: number; epa: number | null }): boolean`
  - `LOW_VALUE = { minPoints: 5, maxEpa: 1.0 }`

- [ ] **Step 1: Failing tests.**
  - playSummary unit tests:
    - the exact example row above
    - a negative EPA uses `−`
    - a null EPA omits the EPA part
    - `isLowValue({points: 6, epa: 0.6})` is true
    - `isLowValue({points: 6, epa: 2.1})` is false
    - `isLowValue({points: -2, epa: -3})` is false
    - `isLowValue({points: 6, epa: null})` is false
  - e2e (390×844):
    - The team page shows, per breakdown player, the points, an `EPA` value and `pts/opp` with `avg` for the position.
    - No page contains "TD-dependent", "Big-play driven", "Volume, no luck", "Efficient" or "Quiet day".
    - The player page summary shows "Fantasy points" vs. "Value created (EPA)" and "Points per opportunity" vs. "<POS> avg".
    - Play rows match the format.
    - The low-value play has the `data-low-value="true"` attribute.
    - A `null` rate renders "—".
- [ ] **Step 2: Run** `npx vitest run lib/playSummary.test.ts && npx playwright test`. Expect FAIL.
- [ ] **Step 3: Implement.** Keep the existing visual language: muted styling for low-value rows, no badges.
- [ ] **Step 4: Run** `npm test`, `npx playwright test`, `npx tsc --noEmit`, lint and `npm run build`. Expect PASS and clean.
- [ ] **Step 5:** Regenerate the 390×844 screenshots of the team and player pages.
- [ ] **Step 6: Commit** `feat(web): EPA per play and points-per-opportunity comparisons`
