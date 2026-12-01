"""Turn nflverse play-by-play into per-(play, player) stat lines keyed by Sleeper scoring keys."""
import polars as pl

STAT_KEYS = [
    "pass_yd", "pass_td", "pass_int", "pass_2pt",
    "rush_yd", "rush_td", "rush_2pt",
    "rec", "rec_yd", "rec_td", "rec_2pt",
    "fum_lost",
]

KEEP = ["season", "week", "game_id", "play_id", "qtr", "time", "desc",
        "yardline_100", "epa", "yards_after_catch"]


def _flag(col: str) -> pl.Expr:
    return pl.col(col).fill_null(0.0)


def _num(col: str) -> pl.Expr:
    return pl.col(col).fill_null(0.0)


def extract_stat_lines(pbp: pl.DataFrame) -> pl.DataFrame:
    plays = pbp.filter(pl.col("play_type").is_not_null() & (pl.col("play_type") != "no_play"))
    two_pt = pl.col("two_point_conv_result") == "success"
    # nflverse: the receiver of a 2-pt pass has complete_pass 0 and null yards, so no rec credit.
    zero = pl.lit(0.0)

    roles = [
        ("passer_player_id", {
            "pass_yd": _num("passing_yards"), "pass_td": _flag("pass_touchdown"),
            "pass_int": _flag("interception"), "pass_2pt": two_pt.cast(pl.Float64)}),
        ("rusher_player_id", {
            "rush_yd": _num("rushing_yards"), "rush_td": _flag("rush_touchdown"),
            "rush_2pt": two_pt.cast(pl.Float64)}),
        ("receiver_player_id", {
            "rec": _flag("complete_pass"), "rec_yd": _num("receiving_yards"),
            "rec_td": _flag("pass_touchdown"), "rec_2pt": two_pt.cast(pl.Float64)}),
        ("fumbled_1_player_id", {"fum_lost": _flag("fumble_lost")}),
    ]
    frames = []
    for id_col, exprs in roles:
        frames.append(
            plays.filter(pl.col(id_col).is_not_null())
            .select(
                *KEEP,
                pl.col(id_col).alias("gsis_id"),
                *[exprs.get(k, zero).alias(k) for k in STAT_KEYS],
            )
        )
    long = pl.concat(frames)

    # one row per (play, player): a player may hold several roles on one play.
    agg = long.group_by(["game_id", "play_id", "gsis_id"], maintain_order=True).agg(
        *[pl.col(c).first() for c in KEEP if c not in ("game_id", "play_id")],
        *[pl.col(k).sum() for k in STAT_KEYS],
    )
    agg = agg.filter(pl.any_horizontal([pl.col(k) != 0 for k in STAT_KEYS]))

    return agg.select(
        pl.col("season").cast(pl.Int64),
        pl.col("week").cast(pl.Int64),
        "game_id",
        pl.col("play_id").cast(pl.Int64),
        "gsis_id",
        pl.col("qtr").cast(pl.Int64),
        pl.col("time").alias("clock"),
        "desc",
        pl.col("yardline_100").cast(pl.Int64),
        pl.col("epa").cast(pl.Float64),
        pl.col("yards_after_catch").cast(pl.Float64).alias("yac"),
        pl.struct(*[pl.col(k).cast(pl.Float64) for k in STAT_KEYS]).alias("stats"),
    ).sort(["game_id", "play_id", "gsis_id"])
