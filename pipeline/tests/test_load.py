from pathlib import Path

import polars as pl
import pytest

from snap_pipeline.load import (apply_schema, load_player_ids, load_snap_counts,
                                load_week)

FIXTURE = Path(__file__).parent / "fixtures" / "pbp_sample.parquet"


@pytest.fixture
def pbp():
    return pl.read_parquet(FIXTURE)


@pytest.fixture
def db(conn):
    apply_schema(conn)
    return conn


def count(conn, sql, *args):
    return conn.execute(sql, args).fetchone()[0]


def test_upsert_is_idempotent(db, pbp):
    n1 = load_week(db, 2025, 1, pbp=pbp)
    rows1 = count(db, "SELECT count(*) FROM stat_lines")
    n2 = load_week(db, 2025, 1, pbp=pbp)
    assert n1 == n2 == rows1 > 0
    assert count(db, "SELECT count(*) FROM stat_lines") == rows1


def test_stats_stored_as_jsonb_without_zero_keys(db, pbp):
    load_week(db, 2025, 1, pbp=pbp)
    stats, desc = db.execute(
        "SELECT stats, description FROM stat_lines WHERE play_id = 101 AND gsis_id = 'QB1'"
    ).fetchone()
    assert stats == {"pass_yd": 12, "pass_td": 1, "pass_att": 1, "pass_cmp": 1, "pass_fd": 1}
    assert desc


def test_games_loaded_records_each_game(db, pbp):
    second = pbp.with_columns(pl.lit("2025_01_CCC_DDD").alias("game_id"))
    load_week(db, 2025, 1, pbp=pl.concat([pbp, second]))
    games = [r[0] for r in db.execute("SELECT game_id FROM games_loaded ORDER BY 1")]
    assert games == ["2025_01_AAA_BBB", "2025_01_CCC_DDD"]
    assert count(db, "SELECT count(DISTINCT game_id) FROM stat_lines") == 2


def test_reload_replaces_a_games_rows(db, pbp):
    load_week(db, 2025, 1, pbp=pbp)
    db.execute("INSERT INTO stat_lines (season, week, game_id, play_id, gsis_id, stats) "
               "VALUES (2025, 1, '2025_01_AAA_BBB', 99999, 'STALE', '{}')")
    db.commit()
    load_week(db, 2025, 1, pbp=pbp)
    assert count(db, "SELECT count(*) FROM stat_lines WHERE gsis_id = 'STALE'") == 0


def test_player_ids_maps_sleeper_to_gsis(db):
    ids = pl.DataFrame({
        "sleeper_id": ["4866", "4866", "7", None],
        "gsis_id": ["00-0036223", "00-0036223", None, "00-1"],
        "name": ["A Player", "A Player", "B", "C"],
        "position": ["RB", "RB", "WR", "TE"],
        "pfr_id": ["PlayA00", "PlayA00", None, None],
    })
    assert load_player_ids(db, ids=ids) == 2  # dupes collapse; rows missing sleeper_id skipped
    assert db.execute("SELECT gsis_id, name, position FROM player_ids WHERE sleeper_id = '4866'"
                      ).fetchone() == ("00-0036223", "A Player", "RB")


def test_player_ids_keeps_rows_without_gsis(db):
    ids = pl.DataFrame({"sleeper_id": ["7"], "gsis_id": [None], "name": ["Rookie"],
                        "position": ["WR"], "pfr_id": [None]}, schema_overrides={"gsis_id": pl.Utf8})
    assert load_player_ids(db, ids=ids) == 1
    assert db.execute("SELECT gsis_id, name, position FROM player_ids WHERE sleeper_id = '7'"
                      ).fetchone() == (None, "Rookie", "WR")


def test_player_ids_prefers_row_with_gsis_on_duplicate_sleeper_id(db):
    ids = pl.DataFrame({"sleeper_id": ["9", "9"], "gsis_id": [None, "G9"], "name": ["x", "x"],
                        "position": ["RB", "RB"], "pfr_id": [None, None]})
    load_player_ids(db, ids=ids)
    assert db.execute("SELECT gsis_id FROM player_ids WHERE sleeper_id = '9'").fetchone() == ("G9",)


def test_player_ids_normalise_pk_to_k(db):
    ids = pl.DataFrame({"sleeper_id": ["17", "18", "19"], "gsis_id": ["GK", "GL", "GP"],
                        "name": ["Kicker", "Backer", "Punter"], "position": ["PK", "LB", "PN"],
                        "pfr_id": [None, None, None]})
    load_player_ids(db, ids=ids)
    rows = db.execute("SELECT sleeper_id, position FROM player_ids ORDER BY 1").fetchall()
    assert rows == [("17", "K"), ("18", "LB"), ("19", "PN")]


def test_snap_counts_join_pfr_to_gsis(db):
    ids = pl.DataFrame({"sleeper_id": ["1", "2"], "gsis_id": ["G1", "G2"],
                        "name": ["a", "b"], "position": ["RB", "WR"],
                        "pfr_id": ["PfrA00", "PfrB00"]})
    snaps = pl.DataFrame({"season": [2025] * 3, "week": [1] * 3,
                          "pfr_player_id": ["PfrA00", "PfrB00", "Unknown00"],
                          "offense_pct": [0.75, 0.5, 0.1]})
    assert load_snap_counts(db, 2025, 1, snaps=snaps, ids=ids) == 2
    rows = db.execute("SELECT gsis_id, offense_pct FROM snap_counts ORDER BY 1").fetchall()
    assert rows == [("G1", 0.75), ("G2", 0.5)]
    assert load_snap_counts(db, 2025, 1, snaps=snaps, ids=ids) == 2
    assert count(db, "SELECT count(*) FROM snap_counts") == 2


def test_fetch_player_ids_normalises_numeric_ids(monkeypatch):
    import nflreadpy
    from snap_pipeline.load import fetch_player_ids
    raw = pl.DataFrame({"sleeper_id": [4866.0, 7.0, None], "gsis_id": ["G1", "G2", "G3"],
                        "pfr_id": ["P1", None, "P3"], "name": ["a", "b", "c"],
                        "position": ["RB", "WR", "TE"]})
    monkeypatch.setattr(nflreadpy, "load_ff_playerids", lambda: raw)
    out = fetch_player_ids()
    assert out["sleeper_id"].to_list() == ["4866", "7"]
    assert out.schema["sleeper_id"] == pl.Utf8

    raw_int = raw.with_columns(pl.col("sleeper_id").fill_null(0).cast(pl.Int64))
    monkeypatch.setattr(nflreadpy, "load_ff_playerids", lambda: raw_int)
    assert fetch_player_ids()["sleeper_id"].to_list() == ["4866", "7", "0"]


def test_fetch_player_ids_falls_back_on_network_error_and_logs(monkeypatch, caplog):
    import nflreadpy
    import snap_pipeline.load as load

    def boom():
        raise ConnectionError("403")
    monkeypatch.setattr(nflreadpy, "load_ff_playerids", boom)
    monkeypatch.setattr(pl, "read_csv", lambda *a, **k: pl.DataFrame(
        {"sleeper_id": ["4866", ""], "gsis_id": ["G1", "G2"]}))
    with caplog.at_level("WARNING"):
        out = load.fetch_player_ids()
    assert out["sleeper_id"].to_list() == ["4866"]
    assert "falling back" in caplog.text


def test_fetch_player_ids_fallback_treats_na_as_null(monkeypatch, tmp_path):
    import nflreadpy
    import snap_pipeline.load as load

    csv = tmp_path / "db_playerids.csv"
    csv.write_text('sleeper_id,gsis_id,pfr_id,name,position\n'
                   '4866,00-0036223,BarkSa00,Saquon Barkley,RB\n'
                   'NA,00-0000001,NA,No Sleeper,WR\n'
                   '9999,NA,NA,No Gsis,TE\n')

    def boom():
        raise ConnectionError("403")
    monkeypatch.setattr(nflreadpy, "load_ff_playerids", boom)
    monkeypatch.setattr(load, "FF_PLAYERIDS_FALLBACK_URL", str(csv))
    out = load.fetch_player_ids()
    assert out["sleeper_id"].to_list() == ["4866", "9999"]
    assert out["gsis_id"].to_list() == ["00-0036223", None]
    assert out["pfr_id"].to_list() == ["BarkSa00", None]


def test_fetch_player_ids_does_not_mask_other_errors(monkeypatch):
    import nflreadpy
    from snap_pipeline.load import fetch_player_ids

    def bug():
        raise KeyError("schema change")
    monkeypatch.setattr(nflreadpy, "load_ff_playerids", bug)
    with pytest.raises(KeyError):
        fetch_player_ids()
