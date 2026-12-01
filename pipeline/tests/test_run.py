import polars as pl
import pytest

import snap_pipeline.run as run


@pytest.mark.parametrize("latest,explicit,expected", [
    (12, None, [11, 12]),
    (1, None, [1]),
    (12, 5, [5]),
])
def test_weeks_to_load(latest, explicit, expected):
    assert run.weeks_to_load(latest, explicit) == expected


class FakeConn:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _patch(monkeypatch, max_week):
    calls = []
    pbp = pl.DataFrame({"week": [1, max_week]})
    monkeypatch.setattr(run.nflreadpy, "load_pbp", lambda season: pbp)
    monkeypatch.setattr(run, "fetch_player_ids", lambda: "IDS")
    monkeypatch.setattr(run.psycopg, "connect", lambda url: FakeConn())
    monkeypatch.setattr(run, "apply_schema", lambda conn: None)
    monkeypatch.setattr(run, "load_player_ids", lambda conn, ids: 3)
    monkeypatch.setattr(run, "load_week", lambda conn, s, w, pbp: calls.append(("week", s, w)) or 10)
    monkeypatch.setattr(run, "load_snap_counts",
                        lambda conn, s, w, ids: calls.append(("snaps", s, w)) or 5)
    monkeypatch.setenv("DATABASE_URL", "postgresql://x")
    return calls


def test_main_without_week_reloads_previous_week_too(monkeypatch, capsys):
    calls = _patch(monkeypatch, 12)
    run.main(["--season", "2026"])
    assert calls == [("week", 2026, 11), ("snaps", 2026, 11), ("week", 2026, 12), ("snaps", 2026, 12)]
    out = capsys.readouterr().out
    assert "week=11" in out and "week=12" in out


def test_main_with_week_loads_only_that_week(monkeypatch):
    calls = _patch(monkeypatch, 12)
    run.main(["--season", "2026", "--week", "4"])
    assert calls == [("week", 2026, 4), ("snaps", 2026, 4)]
