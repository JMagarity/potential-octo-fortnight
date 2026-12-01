# Snap Review

Enter a Sleeper username and see where every fantasy point came from, play by play. The app pulls each player's stat lines for the week from nflverse play-by-play data, converts them to your league's scoring, and shows the plays behind each total.

## Repo layout

- `pipeline/` - Python job that loads play-by-play stat lines, player id maps and snap counts into Postgres.
- `web/` - Next.js app that reads from Postgres and calls the Sleeper API.
- `db/` - `schema.sql`, the Postgres schema shared by both.
- `.github/workflows/` - `pipeline.yml`, a scheduled GitHub Action that refreshes the data during the season.

## Local development

Pipeline: see [pipeline/README.md](pipeline/README.md) for the local Postgres steps and the test setup.

Web:

    cd web
    npm install
    npm run dev          # http://localhost:3000

The app needs `DATABASE_URL` to show data. Copy `web/.env.example` to `web/.env.local` and fill it in. Tests:

    npm test             # unit tests (vitest)
    npx playwright test  # end-to-end tests; starts its own dev server with fixtures

`web/playwright.config.ts` points Chrome at `/usr/bin/google-chrome`. Change `executablePath` there if Chrome lives somewhere else on your machine.

## Deploy checklist

1. **Create the database.** Make a Neon Postgres database and copy its connection string. Apply the schema:

       export DATABASE_URL='postgresql://...'
       psql "$DATABASE_URL" -f db/schema.sql

   The schema is idempotent. The pipeline also applies it on each run.

2. **Backfill the season.** From `pipeline/`, install the package and run the loader once for each completed week, starting at week 1:

       cd pipeline
       pip install -e .        # Python 3.12+
       DATABASE_URL=postgresql://... python -m snap_pipeline.run --season 2026 --week 1
       DATABASE_URL=postgresql://... python -m snap_pipeline.run --season 2026 --week 2

   Repeat for each week through the last completed week. After that, a run without `--week` loads the latest week in the play-by-play and the week before it.

3. **Put the code on GitHub and add the secret.** Push this repo to GitHub. In the repo settings, add an Actions secret named `DATABASE_URL` with the same connection string. The scheduled workflow `.github/workflows/pipeline.yml` then refreshes the data on its own. It reads an optional repo variable `SEASON` and defaults to 2026.

4. **Deploy the web app on Vercel.** Import the GitHub repo into Vercel and set the Root Directory to `web`. Use the Pro plan, since the free plan does not allow commercial use. Add an environment variable `DATABASE_URL` for the production environment. On Vercel use Neon's **pooled** connection string (the host contains `-pooler`), since serverless functions open many short-lived connections.

5. **Verify.** Open the production URL, enter your Sleeper username, and check that each player's total for the latest completed week matches the Sleeper app.

## Known gaps

Totals always match Sleeper because each player's total is Sleeper's own number. The parts below are not broken down play by play yet, so they show up in the labeled "Other / adjustments" row on the player page:

- TE premium (`bonus_rec_te`). It needs a position join in scoring and is not modeled.
- Return touchdowns and fumble-recovery touchdowns.
- A second fumbler on the same play (only the first fumbler is credited with `fum_lost`).
- Sacks are not pass attempts. They are stored as `pass_sack` / `pass_sack_yd` on the passer (unscored unless your league scores them) so a QB's EPA includes them. After deploying this change, reload all completed weeks so sack rows exist.
- Kickers, team defenses, IDP and punters show Sleeper's total with no play breakdown.
