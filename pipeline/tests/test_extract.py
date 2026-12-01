from pathlib import Path

import polars as pl
import pytest

from snap_pipeline.extract import extract_stat_lines

FIXTURE = Path(__file__).parent / "fixtures" / "pbp_sample.parquet"


@pytest.fixture
def sample():
    return pl.read_parquet(FIXTURE)


def lines(sample, play_id):
    return extract_stat_lines(sample.filter(pl.col("play_id") == play_id))


def stats_for(out, gsis_id):
    return out.filter(pl.col("gsis_id") == gsis_id).row(0, named=True)["stats"]


def test_output_schema(sample):
    out = extract_stat_lines(sample)
    assert out.columns == ["season", "week", "game_id", "play_id", "gsis_id", "qtr",
                           "clock", "desc", "yardline_100", "epa", "yac", "stats"]
    assert out.schema["play_id"] == pl.Int64
    assert out.schema["qtr"] == pl.Int64
    assert isinstance(out.schema["stats"], pl.Struct)


def test_pass_td_credits_passer_and_receiver(sample):
    out = lines(sample, 101)
    qb, wr = stats_for(out, "QB1"), stats_for(out, "WR1")
    assert qb["pass_yd"] == 12 and qb["pass_td"] == 1
    assert wr["rec"] == 1 and wr["rec_yd"] == 12 and wr["rec_td"] == 1
    row = out.row(0, named=True)
    assert row["clock"] == "10:00" and row["yac"] == 5 and row["yardline_100"] == 12


def test_one_yard_rush_td_keeps_yardline(sample):
    row = lines(sample, 102).row(0, named=True)
    assert row["yardline_100"] == 1 and row["stats"]["rush_td"] == 1
    assert row["stats"]["rush_yd"] == 1


def test_two_point_rush_conversion(sample):
    out = lines(sample, 103)
    assert out.height == 1
    assert out["gsis_id"][0] == "RB1"
    assert out["stats"][0]["rush_2pt"] == 1


def test_two_point_pass_conversion(sample):
    out = lines(sample, 107)
    assert stats_for(out, "QB1")["pass_2pt"] == 1
    assert stats_for(out, "WR1")["rec_2pt"] == 1
    assert stats_for(out, "WR1")["rec"] == 0


def test_failed_two_point_and_incompletion_make_no_lines(sample):
    assert lines(sample, 110).height == 0
    assert lines(sample, 109).height == 0


def test_interception_credits_passer(sample):
    out = lines(sample, 106)
    assert out.height == 1
    assert stats_for(out, "QB1")["pass_int"] == 1


def test_fumble_lost_credits_fumbler_not_rusher(sample):
    out = lines(sample, 104)
    assert stats_for(out, "WR2")["fum_lost"] == 1
    assert stats_for(out, "RB1")["fum_lost"] == 0
    assert stats_for(out, "RB1")["rush_yd"] == 4


def test_no_play_rows_dropped(sample):
    assert lines(sample, 105).height == 0


def test_null_play_type_dropped(sample):
    assert lines(sample, 108).height == 0
