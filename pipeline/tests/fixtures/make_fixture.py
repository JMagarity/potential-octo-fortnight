"""Build the hand-made play-by-play fixture (real nflverse column names).

Run: python tests/fixtures/make_fixture.py
"""
from pathlib import Path

import polars as pl

COLS = {
    "season": pl.Int32, "week": pl.Int32, "game_id": pl.String, "play_id": pl.Float64,
    "qtr": pl.Float64, "time": pl.String, "desc": pl.String, "play_type": pl.String,
    "yardline_100": pl.Float64, "epa": pl.Float64, "yards_after_catch": pl.Float64,
    "passer_player_id": pl.String, "receiver_player_id": pl.String,
    "rusher_player_id": pl.String, "passing_yards": pl.Float64, "yards_gained": pl.Float64,
    "receiving_yards": pl.Float64, "rushing_yards": pl.Float64,
    "complete_pass": pl.Float64, "pass_touchdown": pl.Float64,
    "rush_touchdown": pl.Float64, "interception": pl.Float64,
    "two_point_conv_result": pl.String, "fumble_lost": pl.Float64,
    "fumbled_1_player_id": pl.String,
    "rush_attempt": pl.Float64, "pass_attempt": pl.Float64, "incomplete_pass": pl.Float64,
    "sack": pl.Float64, "two_point_attempt": pl.Float64, "qb_kneel": pl.Float64,
    "first_down_rush": pl.Float64, "first_down_pass": pl.Float64,
}

# nflverse flags (as in real 2025/2026 pbp): sacks have pass_attempt=1; kneels have rush_attempt=1;
# two-point tries have rush_attempt/pass_attempt=1 and two_point_attempt=1.
FLAGS = ("rush_attempt", "pass_attempt", "incomplete_pass", "sack", "two_point_attempt",
         "qb_kneel", "first_down_rush", "first_down_pass")


def play(play_id, **kw):
    base = dict.fromkeys(COLS)
    base.update(season=2025, week=1, game_id="2025_01_AAA_BBB", play_id=float(play_id), qtr=1.0,
                time="10:00", epa=0.5, complete_pass=0.0, pass_touchdown=0.0,
                rush_touchdown=0.0, interception=0.0, fumble_lost=0.0)
    base.update(dict.fromkeys(FLAGS, 0.0))
    base.update(kw)
    return base


ROWS = [
    play(101, desc="QB1 pass complete to WR1 for 12 yards TOUCHDOWN", play_type="pass",
         yardline_100=12.0, yards_after_catch=5.0, passer_player_id="QB1",
         receiver_player_id="WR1", passing_yards=12.0, receiving_yards=12.0,
         complete_pass=1.0, pass_touchdown=1.0, pass_attempt=1.0, first_down_pass=1.0),
    play(102, desc="RB1 1 yard rushing TOUCHDOWN", play_type="run", yardline_100=1.0,
         rusher_player_id="RB1", rushing_yards=1.0, rush_touchdown=1.0, rush_attempt=1.0,
         first_down_rush=1.0),
    play(103, desc="TWO-POINT CONVERSION ATTEMPT RB1 rushes. ATTEMPT SUCCEEDS", play_type="run",
         yardline_100=2.0, rusher_player_id="RB1", two_point_conv_result="success",
         rush_attempt=1.0, two_point_attempt=1.0),
    play(104, desc="RB1 rushes for 4 yards, FUMBLES (WR2), lost", play_type="run",
         yardline_100=40.0, rusher_player_id="RB1", rushing_yards=4.0, fumble_lost=1.0,
         fumbled_1_player_id="WR2", rush_attempt=1.0),
    play(105, desc="RB1 rushes for 30 yards. NULLIFIED by penalty", play_type="no_play",
         yardline_100=50.0, rusher_player_id="RB1", rushing_yards=30.0),
    play(106, desc="QB1 pass intercepted", play_type="pass", yardline_100=30.0,
         passer_player_id="QB1", receiver_player_id="WR1", interception=1.0, pass_attempt=1.0),
    play(107, desc="TWO-POINT CONVERSION QB1 pass to WR1 is good", play_type="pass",
         yardline_100=2.0, passer_player_id="QB1", receiver_player_id="WR1",
         two_point_conv_result="success", pass_attempt=1.0, two_point_attempt=1.0),
    play(108, desc="Kickoff", play_type=None),
    play(109, desc="QB1 pass incomplete to WR1", play_type="pass", yardline_100=25.0,
         passer_player_id="QB1", receiver_player_id="WR1", pass_attempt=1.0,
         incomplete_pass=1.0),
    play(110, desc="TWO-POINT CONVERSION ATTEMPT RB1 rushes. ATTEMPT FAILS", play_type="run",
         yardline_100=2.0, rusher_player_id="RB1", two_point_conv_result="failure",
         rush_attempt=1.0, two_point_attempt=1.0),
    play(111, desc="RB1 up the middle for no gain", play_type="run", yardline_100=45.0,
         rusher_player_id="RB1", rushing_yards=0.0, rush_attempt=1.0),
    play(112, desc="QB1 sacked for -7 yards", play_type="pass", yardline_100=35.0,
         passer_player_id="QB1", pass_attempt=1.0, sack=1.0, yards_gained=-7.0),
    play(113, desc="QB1 kneels to -1", play_type="qb_kneel", yardline_100=70.0,
         rusher_player_id="QB1", rushing_yards=-1.0, rush_attempt=1.0, qb_kneel=1.0),
]

if __name__ == "__main__":
    out = Path(__file__).with_name("pbp_sample.parquet")
    pl.DataFrame(ROWS, schema=COLS).write_parquet(out)
    print(f"wrote {out}")
