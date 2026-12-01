# Fantasy Point Breakdown — Design

*Working name: Snap Review. Date: 2026-11-30. Status: draft for Joey's approval.*

## Why this exists

Joey checked his phone after a Sunday away from screens and saw Chris Rodriguez scored 26 fantasy points. Then he found out it came from three 1-yard TDs. The box score made a TD-dependent game look like a breakout. Fantasy players have no fast way to see where their points came from, or whether a big week is repeatable.

The product: after the games, connect your Sleeper account and get a quick review of every point your players scored. Each point is tied to the play that produced it, with advanced stats and a plain-English read on the week.

Long-term vision (not v1): tap any play and watch a top-down replay of all 22 players. That needs licensed player-tracking data, so it waits until v1 proves people care.

## Who it's for

Fantasy football nerds who want to understand their team, not just see totals. Mostly Sleeper users at first.

## Goals

- A user enters their Sleeper username, picks a league and week, and sees every player on their roster with that week's points broken down play by play.
- Points are calculated with **that league's own scoring settings** (PPR, half-PPR, bonuses), so the totals match what Sleeper shows.
- Each player gets a short verdict that sums up the week ("TD-dependent", "Volume, no luck", "Big-play driven", "Efficient").
- Advanced stats on each play and in each player's summary: EPA, yard line the play started from, yards after catch, target/carry share, red-zone touches, snap share.
- The review takes about two minutes and works well on a phone.
- **Public launch with clips included.** Joey chose a full public launch (X/Reddit) over a quick private test, even if that pushes the date. Target: launch for the late fantasy playoffs / championship weeks if it is solid by then; otherwise launch in the 2027 preseason. Quality and correct numbers beat the date.
- **Shareable clips (Remotion):** a short, auto-generated "Your week in points" video per team or player, made to be posted on X/Reddit. This is the main marketing channel and ships at launch.
- **Built for public traffic from day one:** cached Sleeper and nflverse data, polite use of Sleeper's API (cache league/roster lookups, back off on errors), and hard caps on clip rendering so costs can't run away.

## Budget and ownership

- Joey's personal side project, not tied to his employer.
- Running costs must stay under **about $100/month in season** (much less in the offseason).
- Remotion: use the individual/small-team license terms. **Confirm the current terms before launch.** If a paid license turns out to be required, switch clips to static share images until it's resolved.

## Non-goals (v1)

- No play replays or player-tracking animation.
- No live/in-game updates. Data refreshes after games end (overnight is fine).
- No ESPN or Yahoo leagues. Sleeper only.
- No payments. v1 is free; we measure usage to decide what the paid tier is.
- No start/sit advice, projections, or AI chat. RotoBot and others already do that.

## Anti-goals (would make this a failure even if it works)

- **Totals that don't match Sleeper.** If our math disagrees with the app, users won't trust anything else. Mismatches must be rare, visible, and explained (e.g. "stat correction pending").
- **Fake-looking visuals.** No animations that pretend to show real player movement when we don't have the data.
- **Slow or cluttered review.** If it takes longer than reading the box score, it has failed.
- Using NFL video or logos in a way that invites a takedown.

## Data sources

| Need | Source | Notes |
|---|---|---|
| Every play, with players involved, yards, yard line, EPA, etc. | nflverse play-by-play (free; via `nflreadpy` / nflverse-data releases) | Updated regularly during the season. Recent games may lag by hours. |
| Snap counts / participation | nflverse snap counts | For snap share. |
| Sleeper user → leagues → rosters → scoring settings → weekly matchup points | Sleeper public API (read-only, no login) | `/user/<username>`, `/user/<id>/leagues/nfl/<season>`, `/league/<id>`, `/league/<id>/rosters`, `/league/<id>/matchups/<week>` |
| Map Sleeper player IDs to NFL player IDs | nflverse player ID table (`ff_playerids`) | Includes `sleeper_id` and `gsis_id`. |

**Reconciliation:** for each player, compare our play-by-play total against Sleeper's official `players_points` for that matchup week. If they differ, show Sleeper's number as the total and label the gap (most often stat corrections, or scoring categories we don't model yet).

## Approaches considered

1. **Score breakdown first on free data, replays later. Chosen.** It delivers the core value (where did my points come from?) at almost no data cost, can ship before the fantasy playoffs, and tests demand before anyone pays for tracking data.
2. **Replays from day one with licensed tracking data.** This is the full vision, but it means a licensing deal or months of computer-vision work, and the cost comes before any proof of demand.
3. **Animated play diagrams from play-by-play only.** Dropped. The movement would be invented, which goes against "show me the actual run" and risks trust.

Joey also asked about Remotion. Decision: use Remotion for the shareable marketing clips (Goal above). The in-app experience stays a normal web page, not video files. A future replay viewer would animate in the browser, with Remotion used only for exporting clips. Remotion's license terms need checking before it's used commercially.

## What the user sees (v1)

1. **Landing:** a one-line pitch and an example breakdown (Chris Rodriguez-style). Then a field for "Your Sleeper username".
2. **League + week picker:** defaults to the most recent completed week.
3. **Team review:** starters first, then bench. Each row shows player, total points, a verdict chip, and a small bar showing where the points came from (TDs / yards / receptions / bonuses).
4. **Player detail:** a list of every play that scored points (e.g. "Q3 · 1-yd rush TD from the 1 · +6.1"), with EPA and context on each, and a summary block with advanced stats.
5. **Share:** "Make a clip" renders a Remotion video of the team's or a player's week, ready to download or post.

## Decisions made for Joey (my calls; he can override)

- **Stack:** Next.js (TypeScript) web app; a scheduled Python job pulls nflverse data into a small database (SQLite/Postgres) after each game slate; Remotion for clips. This keeps everything in one ecosystem Claude Code works well in.
- **Identity:** no accounts in v1. Users just type their Sleeper username (it's public). An optional email field captures interest in replays and paid features.
- **Verdict rules:** simple, transparent thresholds (e.g. "TD-dependent" when more than 50% of points came from TDs and most TDs started inside the 5). Tuned by hand, not machine learning.
- **Clips:** animated score-breakdown cards (numbers, bars, play list), not field replays. Rendered with Remotion Lambda on Joey's AWS account (pay per render). Each team-week clip is rendered once and cached. A daily render cap and an AWS budget alert keep spend inside the monthly limit; when the cap is hit, users get a static share image instead.
- **Hosting:** Vercel Pro (~$20/mo; the free plan doesn't allow commercial use) for the web app, a managed Postgres free/low tier (e.g. Neon or Supabase), and the nflverse data job on a scheduled GitHub Action. Rough in-season estimate: $20 hosting + $0–25 database + render costs under the cap, comfortably under $100.

## Left to the builder

- Exact schema, file layout, and job scheduling details.
- Which advanced stats appear by default and which sit behind a "more" toggle.
- Visual design (should feel modern and mobile-first; use the frontend-design guidance).
- How to handle edge cases: defensive/kicker scoring (show totals with lighter breakdowns if needed), traded players, bye weeks, players on IR.

## Later (after v1)

- Paid tier: every player's breakdown (opponent, waiver targets), season-long trends, more clip styles.
- Replays: price licensed tracking data (e.g. SkillCorner, Genius Sports). Prototype the browser replay viewer using NFL Big Data Bowl historical data.
- ESPN/Yahoo leagues.

## Revision 2026-12-01: efficiency, not labels

Joey clarified the goal. The page is for reviewing each play that earned a player fantasy points and judging whether the player was efficient at creating value. It is not for tagging the player.

**Approaches considered:** per-play EPA, per-play success rate, and points per opportunity versus the position average. **Picked by Joey:** EPA and points per opportunity. Success rate is dropped.

- **Verdict labels are removed** everywhere ("TD-dependent", "Efficient" and the others), and the verdict rules go with them.
- **Each scoring play shows fantasy points next to EPA.** Example: `Q3 · 1-yd rush TD from the 1 · +6.0 pts · +0.6 EPA`.
  - EPA is nflverse's per-play expected points added.
  - A play with a lot of fantasy points and little value is visually de-emphasised. Threshold (my call): points ≥ 5 and EPA < 1.0.
- **Player summary:**
  - Fantasy points vs. total EPA of his plays.
  - Points per opportunity vs. the average at his position. An opportunity is a carry or target for RB/WR/TE/FB, and a pass attempt or carry for QBs.
  - The average is season-to-date through the selected week, across every player at that position, scored with this league's settings.
  - Both sides use play-level points, so yardage bonuses and stat corrections, which live in the adjustment line, don't skew the comparison.
- **Team list rows** show points, EPA and points per opportunity vs. the position average.
- **No new data source.** Averages are aggregated from `stat_lines` joined to `player_ids`.
- My call: a play's EPA is credited in full to every player on it. A passer and his receiver both see that play's EPA.
