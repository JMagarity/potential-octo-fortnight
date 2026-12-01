"""CLI: python -m snap_pipeline.run --season 2026 [--week N]  (DATABASE_URL in env)."""
import argparse
import os

import nflreadpy
import psycopg

from snap_pipeline.load import (apply_schema, fetch_player_ids, load_player_ids,
                                load_snap_counts, load_week)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, required=True)
    ap.add_argument("--week", type=int, help="default: latest week present in the season's pbp")
    args = ap.parse_args(argv)

    pbp = nflreadpy.load_pbp(args.season)
    week = args.week or int(pbp["week"].max())

    ids = fetch_player_ids()
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        apply_schema(conn)
        n_ids = load_player_ids(conn, ids=ids)
        n_lines = load_week(conn, args.season, week, pbp=pbp)
        n_snaps = load_snap_counts(conn, args.season, week, ids=ids)
    print(f"season={args.season} week={week} stat_lines={n_lines} player_ids={n_ids} snap_counts={n_snaps}")


if __name__ == "__main__":
    main()
