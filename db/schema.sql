-- Idempotent schema for the snap pipeline. Applied by snap_pipeline.load.apply_schema.
CREATE TABLE IF NOT EXISTS stat_lines (
  season       integer NOT NULL,
  week         integer NOT NULL,
  game_id      text    NOT NULL,
  play_id      bigint  NOT NULL,
  gsis_id      text    NOT NULL,
  qtr          integer,
  clock        text,
  description  text,
  yardline_100 integer,
  epa          double precision,
  yac          double precision,
  stats        jsonb   NOT NULL,  -- {sleeper_scoring_key: number}; zero-valued keys omitted (missing = 0)
  PRIMARY KEY (game_id, play_id, gsis_id)
);
CREATE INDEX IF NOT EXISTS stat_lines_season_week_gsis ON stat_lines (season, week, gsis_id);

CREATE TABLE IF NOT EXISTS player_ids (
  sleeper_id text PRIMARY KEY,
  gsis_id    text,
  name       text,
  position   text
);
CREATE INDEX IF NOT EXISTS player_ids_gsis ON player_ids (gsis_id);

CREATE TABLE IF NOT EXISTS games_loaded (
  game_id   text PRIMARY KEY,
  season    integer NOT NULL,
  week      integer NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS snap_counts (
  season      integer NOT NULL,
  week        integer NOT NULL,
  gsis_id     text    NOT NULL,
  offense_pct real,               -- fraction 0..1 of team offensive snaps (nflverse convention)
  PRIMARY KEY (season, week, gsis_id)
);
