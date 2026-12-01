# snap-pipeline

Loads nflverse play-by-play stat lines, the Sleeper->GSIS id map and snap counts into Postgres.

    python -m venv .venv && .venv/bin/pip install -e '.[dev]'
    DATABASE_URL=postgresql://... .venv/bin/python -m snap_pipeline.run --season 2026 [--week N]

Without `--week` it loads the latest week present in the season's play-by-play **and the week before it**, so late games and stat corrections to last week are picked up. Schema: `../db/schema.sql` (applied automatically, idempotent).

## Notes
- Snap counts are keyed by PFR player id; they are joined to `gsis_id` through `ff_playerids.pfr_id`. Unmapped players are dropped. `offense_pct` is a 0..1 fraction.
- `stat_lines.stats` is jsonb with zero-valued keys omitted (missing = 0).
- `nflreadpy.load_ff_playerids` downloads from `github.com/.../raw/...`; if that fails (e.g. blocked proxy) we fall back to the same file on `raw.githubusercontent.com`.

## Tests / local Postgres
Tests that touch the DB need `TEST_DATABASE_URL` (skipped otherwise); each test uses a throwaway schema.

    # Postgres refuses to run as root; use a non-root user
    useradd -m pgtest
    su pgtest -c "/usr/lib/postgresql/16/bin/initdb -D ~/data -A trust"
    su pgtest -c "/usr/lib/postgresql/16/bin/pg_ctl -D ~/data -o '-c listen_addresses=localhost -c unix_socket_directories=/tmp' -l ~/pg.log start"
    psql -h localhost -U pgtest postgres -c 'create database snap_test'
    TEST_DATABASE_URL=postgresql://pgtest@localhost/snap_test .venv/bin/pytest
