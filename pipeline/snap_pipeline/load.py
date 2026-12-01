"""Load extracted stat lines, player ids and snap counts into Postgres (all upserts, re-runnable)."""
import logging
from pathlib import Path

import polars as pl
from psycopg.types.json import Jsonb

from snap_pipeline.extract import STAT_KEYS, extract_stat_lines

log = logging.getLogger(__name__)
SCHEMA_SQL = Path(__file__).resolve().parents[2] / "db" / "schema.sql"
# nflreadpy fetches this via github.com/.../raw/..., which some proxies block; raw.githubusercontent.com is the same file.
FF_PLAYERIDS_FALLBACK_URL = "https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_playerids.csv"


def apply_schema(conn) -> None:
    conn.execute(SCHEMA_SQL.read_text())
    conn.commit()


def _normalize_ids(df: pl.DataFrame) -> pl.DataFrame:
    """Cast id columns to text ("4866", never "4866.0"); drop rows with null/empty sleeper_id."""
    def as_id(col: str) -> pl.Expr:
        c = pl.col(col)
        if df.schema[col].is_float():
            c = c.cast(pl.Int64, strict=False)
        return c.cast(pl.Utf8).str.strip_chars().replace("", None).alias(col)

    present = [c for c in ("sleeper_id", "gsis_id", "pfr_id") if c in df.columns]
    return (df.with_columns([as_id(c) for c in present])
            .filter(pl.col("sleeper_id").is_not_null()))


def fetch_player_ids() -> pl.DataFrame:
    """nflverse/dynastyprocess ff_playerids (sleeper_id, gsis_id, pfr_id, name, position, ...).

    Ids are always returned as text. Only network/HTTP failures of the primary loader trigger the
    raw.githubusercontent.com fallback (logged); anything else propagates.
    """
    import nflreadpy

    try:
        df = nflreadpy.load_ff_playerids()
    except (ConnectionError, OSError) as e:
        log.warning("nflreadpy.load_ff_playerids failed (%s); falling back to %s",
                    e, FF_PLAYERIDS_FALLBACK_URL)
        # the CSV writes missing values as a literal NA
        df = pl.read_csv(FF_PLAYERIDS_FALLBACK_URL, infer_schema_length=0,
                         null_values=["NA", "NULL", ""])
    return _normalize_ids(df)


def _nonzero(stats: dict) -> dict:
    return {k: v for k, v in stats.items() if k in STAT_KEYS and v}


def load_week(conn, season: int, week: int, pbp: pl.DataFrame | None = None) -> int:
    """Replace every game's stat lines for (season, week); one transaction. Returns rows written."""
    if pbp is None:
        import nflreadpy
        pbp = nflreadpy.load_pbp(season)
    lines = extract_stat_lines(pbp.filter(pl.col("week") == week))
    written = 0
    with conn.transaction():
        for game_id in lines["game_id"].unique().sort().to_list():
            game = lines.filter(pl.col("game_id") == game_id)
            conn.execute("DELETE FROM stat_lines WHERE game_id = %s", (game_id,))
            rows = [
                (r["season"], r["week"], r["game_id"], r["play_id"], r["gsis_id"], r["qtr"],
                 r["clock"], r["desc"], r["yardline_100"], r["epa"], r["yac"],
                 Jsonb(_nonzero(r["stats"])))
                for r in game.iter_rows(named=True)
            ]
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO stat_lines (season, week, game_id, play_id, gsis_id, qtr, clock,"
                    " description, yardline_100, epa, yac, stats)"
                    " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)"
                    " ON CONFLICT (game_id, play_id, gsis_id) DO UPDATE SET"
                    " season=EXCLUDED.season, week=EXCLUDED.week, qtr=EXCLUDED.qtr,"
                    " clock=EXCLUDED.clock, description=EXCLUDED.description,"
                    " yardline_100=EXCLUDED.yardline_100, epa=EXCLUDED.epa, yac=EXCLUDED.yac,"
                    " stats=EXCLUDED.stats", rows)
            conn.execute(
                "INSERT INTO games_loaded (game_id, season, week, loaded_at) VALUES (%s,%s,%s, now())"
                " ON CONFLICT (game_id) DO UPDATE SET season=EXCLUDED.season, week=EXCLUDED.week,"
                " loaded_at=now()", (game_id, season, week))
            written += len(rows)
    return written


def load_player_ids(conn, ids: pl.DataFrame | None = None) -> int:
    """Upsert sleeper_id -> gsis_id map.

    Rows lacking sleeper_id are skipped. Rows without gsis_id are kept (gsis_id NULL) so the app
    still has the player's name and position. Duplicate sleeper_ids collapse, preferring a row
    with a gsis_id. ff_playerids writes kickers as "PK"; we store Sleeper's "K".
    """
    ids = fetch_player_ids() if ids is None else ids
    ids = (ids.filter(pl.col("sleeper_id").is_not_null())
           .with_row_index("_i")
           .sort([pl.col("gsis_id").is_null(), pl.col("_i")])
           .unique(subset=["sleeper_id"], keep="first", maintain_order=True)
           .with_columns(pl.col("position").replace({"PK": "K"})))
    rows = ids.select("sleeper_id", "gsis_id", "name", "position").rows()
    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO player_ids (sleeper_id, gsis_id, name, position) VALUES (%s,%s,%s,%s)"
            " ON CONFLICT (sleeper_id) DO UPDATE SET gsis_id=EXCLUDED.gsis_id,"
            " name=EXCLUDED.name, position=EXCLUDED.position", rows)
    return len(rows)


def load_snap_counts(conn, season: int, week: int, snaps: pl.DataFrame | None = None,
                     ids: pl.DataFrame | None = None) -> int:
    """nflverse snap counts are keyed by PFR player id; ff_playerids.pfr_id maps it to gsis_id.

    Players without a pfr_id -> gsis_id mapping are dropped.
    """
    if snaps is None:
        import nflreadpy
        snaps = nflreadpy.load_snap_counts(season)
    ids = fetch_player_ids() if ids is None else ids
    pfr_to_gsis = (ids.filter(pl.col("pfr_id").is_not_null() & pl.col("gsis_id").is_not_null())
                   .unique(subset=["pfr_id"], keep="first")
                   .select(pl.col("pfr_id").alias("pfr_player_id"), "gsis_id"))
    rows = (snaps.filter((pl.col("season") == season) & (pl.col("week") == week))
            .join(pfr_to_gsis, on="pfr_player_id", how="inner")
            .group_by("gsis_id").agg(pl.col("offense_pct").max())
            .select("gsis_id", "offense_pct").rows())
    rows = [(season, week, g, p) for g, p in rows]
    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO snap_counts (season, week, gsis_id, offense_pct) VALUES (%s,%s,%s,%s)"
            " ON CONFLICT (season, week, gsis_id) DO UPDATE SET offense_pct=EXCLUDED.offense_pct",
            rows)
    return len(rows)
