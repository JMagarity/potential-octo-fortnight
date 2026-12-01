"""CLI: python -m snap_pipeline.run --season 2026 [--week N]  (DATABASE_URL in env)."""
import argparse
import os

import nflreadpy
import psycopg

from snap_pipeline.load import (apply_schema, fetch_player_ids, load_player_ids,
                                load_snap_counts, load_week)


def weeks_to_load(latest: int, explicit: int | None) -> list[int]:
    """An explicit --week loads just that week. Otherwise reload the previous week as well as the
    latest one, so Monday-night games and stat corrections land in the database."""
    if explicit:
        return [explicit]
    return [w for w in (latest - 1, latest) if w >= 1]


def main(argv=None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, required=True)
    ap.add_argument("--week", type=int,
                    help="default: the latest week in the season's pbp plus the week before it")
    args = ap.parse_args(argv)

    pbp = nflreadpy.load_pbp(args.season)
    weeks = weeks_to_load(int(pbp["week"].max()), args.week)

    ids = fetch_player_ids()
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        apply_schema(conn)
        n_ids = load_player_ids(conn, ids=ids)
        for week in weeks:
            n_lines = load_week(conn, args.season, week, pbp=pbp)
            n_snaps = load_snap_counts(conn, args.season, week, ids=ids)
            print(f"season={args.season} week={week} stat_lines={n_lines} player_ids={n_ids}"
                  f" snap_counts={n_snaps}")


if __name__ == "__main__":
    main()
