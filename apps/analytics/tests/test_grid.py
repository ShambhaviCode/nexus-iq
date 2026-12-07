"""GRID file-feed converter tests.

Uses a small *synthetic* feed written in GRID's envelope format (fictional teams and players). No licensed
hackathon data is stored in this repository.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import zstandard
from fastapi.testclient import TestClient

from nexus_analytics.grid import GridCatalog, convert_series
from nexus_analytics.grid.api import GridDatasetRequest, grid_dataset, grid_status
from nexus_analytics.grid.convert import infer_roles, lane_of
from nexus_analytics.normalize import normalize

BLUE, RED = "100", "200"
HEADER = "series_id,event,stage,scheduled_start,teams,file\n"
ROLES = ["top", "jng", "mid", "bot", "sup"]
POS = {
    "top": (1200, 9000),
    "mid": (7400, 7300),
    "bot": (9000, 1200),
    "sup": (9200, 1300),
    "jng": (4000, 5000),
}


def _player(team: str, role: str, *, final: bool) -> dict:
    pid = f"{team}-{role}"
    neutral = 150 if role == "jng" else 5
    minions = {"top": 250, "mid": 280, "bot": 300, "sup": 30, "jng": 40}[role]
    base = {"id": pid, "name": f"P{pid}", "character": {"id": f"c-{pid}", "name": f"Champ{pid}"}}
    if final:
        base |= {
            "kills": 3,
            "deaths": 2,
            "killAssistsGiven": 4,
            "visionScore": 30,
            "totalMoneyEarned": 12000,
            "unitKills": [
                {"unitName": "minion", "count": minions},
                {"unitName": "neutralMinion", "count": neutral},
            ],
        }
    return base


def _team(tid: str, side: str, won: bool) -> dict:
    return {
        "id": tid,
        "name": "Blue Herons" if tid == BLUE else "Red Kites",
        "side": side,
        "won": won,
        "kills": 15 if won else 6,
        "deaths": 6 if won else 15,
        "firstKill": won,
        "totalMoneyEarned": 70000,
        "objectives": [
            {"type": "destroyTower", "completionCount": 9 if won else 3, "completedFirst": won},
            {"type": "slayInfernalDrake", "completionCount": 2 if won else 0, "completedFirst": won},
            {"type": "slayBaron", "completionCount": 1 if won else 0, "completedFirst": won},
        ],
        "players": [_player(tid, r, final=True) for r in ROLES],
    }


def _env(seq: int, events: list[dict]) -> dict:
    return {
        "id": f"e{seq}",
        "occurredAt": "2026-01-01T00:00:00Z",
        "seriesId": "999",
        "sequenceNumber": seq,
        "events": events,
    }


def _write_feed(path: Path, *, valid: bool = True) -> None:
    game_id = "g-1"
    lines: list[dict] = [_env(1, [{"type": "grid-started-feed", "id": "x"}])]
    seq = 2
    for clock in range(0, 1300, 30):
        events = []
        for tid, side in ((BLUE, "blue"), (RED, "red")):
            for role in ROLES:
                x, y = POS[role] if side == "blue" else (POS[role][1], POS[role][0])
                events.append(
                    {
                        "id": f"a{seq}{tid}{role}",
                        "type": "player-used-ability",
                        "actor": {
                            "type": "player",
                            "state": {
                                "id": f"{tid}-{role}",
                                "side": side,
                                "game": {"position": {"x": x, "y": y}, "totalMoneyEarned": 500 + clock * 5},
                            },
                        },
                        "target": {"type": "ability"},
                        "seriesState": {"games": [{"id": game_id, "clock": {"currentSeconds": clock}}]},
                    }
                )
        if clock == 300:
            events.append(
                {
                    "id": "drag",
                    "type": "player-completed-slayInfernalDrake",
                    "actor": {"type": "player", "state": {"id": f"{BLUE}-jng", "side": "blue"}},
                    "target": {"type": "slayInfernalDrake"},
                    "seriesState": {"games": [{"id": game_id, "clock": {"currentSeconds": clock}}]},
                }
            )
        lines.append(_env(seq, events))
        seq += 1
    final = {
        "format": "best-of-3",
        "valid": valid,
        "games": [
            {
                "id": game_id,
                "sequenceNumber": 1,
                "finished": True,
                "startedAt": "2026-01-01T00:00:00Z",
                "titleVersion": {"name": "16.1"},
                "clock": {"currentSeconds": 1290},
                "teams": [_team(BLUE, "blue", True), _team(RED, "red", False)],
                "draftActions": [
                    {
                        "sequenceNumber": 1,
                        "type": "ban",
                        "drafter": {"id": BLUE},
                        "draftable": {"name": "Azir"},
                    },
                    {
                        "sequenceNumber": 2,
                        "type": "pick",
                        "drafter": {"id": RED},
                        "draftable": {"name": "Jinx"},
                    },
                ],
            }
        ],
    }
    lines.append(
        _env(
            seq, [{"id": "end", "type": "series-ended-game", "includesFullState": True, "seriesState": final}]
        )
    )
    with zstandard.open(path, "wt", encoding="utf-8") as f:
        for line in lines:
            f.write(json.dumps(line) + "\n")


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    (tmp_path / "lol").mkdir()
    _write_feed(tmp_path / "lol" / "events_999_grid.jsonl.zst")
    (tmp_path / "lol" / "series.csv").write_text(
        "series_id,event,stage,scheduled_start,teams,file\n"
        "999,LCS - Test Split 2026,Playoffs,2026-01-01T00:00:00Z,"
        "Blue Herons vs Red Kites,lol/events_999_grid.jsonl.zst\n",
        encoding="utf-8",
    )
    return tmp_path


def test_team_filter_matches_whole_words(tmp_path: Path) -> None:
    (tmp_path / "lol").mkdir()
    (tmp_path / "lol" / "series.csv").write_text(
        HEADER
        + "1,E,S,2026-01-01T00:00:00Z,T1 vs Gen.G,lol/a.jsonl.zst\n"
        + "2,E,S,2026-01-02T00:00:00Z,KT1X vs Fnatic,lol/b.jsonl.zst\n",
        encoding="utf-8",
    )
    catalog = GridCatalog(tmp_path)
    assert [r.series_id for r in catalog.find(team="t1")] == ["1"]
    assert [r.series_id for r in catalog.find(team="Gen.G")] == ["1"]


def test_lane_geometry() -> None:
    assert lane_of(1200, 9000) == "top"
    assert lane_of(9000, 1200) == "bot"
    assert lane_of(7400, 7300) == "mid"
    assert lane_of(300, 300) is None  # inside the blue base


def test_converts_a_series_into_valid_canonical_matches(data_dir: Path) -> None:
    catalog = GridCatalog(data_dir)
    series = catalog.find(team="herons")[0]
    matches, issues = convert_series(catalog.feed_path(series), series)
    assert len(matches) == 1
    assert not [i for i in issues if i["severity"] != "info"]
    m = matches[0]
    blue, red = m["teams"]
    assert (blue["side"], blue["won"], red["won"]) == ("BLUE", True, False)
    assert blue["stats"]["towers"] == 9
    assert blue["stats"]["dragons"] == 2
    assert blue["stats"]["barons"] == 1
    assert blue["stats"]["firstDragon"] is True
    assert red["stats"]["firstDragon"] is False
    assert [p["role"] for p in blue["players"]] == ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]
    assert blue["players"][1]["handle"] == f"P{BLUE}-jng"
    assert blue["bans"] == ["Azir"]
    assert m["series"] == {"externalId": "GRID-S-999", "format": "BO3", "gameNumber": 1}
    assert m["events"][0] == {
        "timestampSeconds": 300,
        "type": "DRAGON",
        "side": "BLUE",
        "subtype": "INFERNAL",
    }
    assert blue["stats"]["goldAt10"] == 5 * (500 + 570 * 5)  # latest value seen before 10:00
    result = normalize("json", json.dumps({"schemaVersion": "nexus.match-dataset/v1", "matches": matches}))
    assert len(result.matches) == 1
    assert not [i for i in result.issues if i.severity == "error"]


def test_invalid_series_is_skipped(tmp_path: Path) -> None:
    (tmp_path / "lol").mkdir()
    _write_feed(tmp_path / "lol" / "f.jsonl.zst", valid=False)
    (tmp_path / "lol" / "series.csv").write_text(
        HEADER + "1,LEC - X 2026,S,2026-01-01T00:00:00Z,A vs B,lol/f.jsonl.zst\n",
        encoding="utf-8",
    )
    catalog = GridCatalog(tmp_path)
    s = catalog.series()[0]
    matches, issues = convert_series(catalog.feed_path(s), s)
    assert matches == []
    assert issues[0]["code"] == "GRID_SESSION_INVALID"


def test_corrupt_clock_readings_are_ignored() -> None:
    from nexus_analytics.grid.convert import _GameTrack

    track = _GameTrack()
    track.advance(120)
    track.advance(498_297)
    assert track.clock == 120
    track.advance(150)
    assert track.clock == 150


def test_roles_fall_back_to_cs_without_positions() -> None:
    players = [_player(BLUE, r, final=True) for r in ROLES]
    roles, used = infer_roles(players, {})
    assert not used
    assert roles[f"{BLUE}-jng"] == "JUNGLE"
    assert roles[f"{BLUE}-sup"] == "SUPPORT"


def test_status_and_dataset_api(data_dir: Path) -> None:
    assert grid_status(data_dir).available is True
    assert grid_status(data_dir / "missing").available is False
    out = grid_dataset(GridDatasetRequest(team="Red Kites"), data_dir)
    assert out["dataset"]["demo"] is False
    assert len(out["matches"]) == 1
    assert out["seriesIds"] == ["999"]


def test_series_file_cannot_escape_data_dir(tmp_path: Path) -> None:
    (tmp_path / "lol").mkdir()
    (tmp_path / "lol" / "series.csv").write_text(
        HEADER + "1,E,S,2026-01-01T00:00:00Z,A vs B,../../etc/passwd\n",
        encoding="utf-8",
    )
    catalog = GridCatalog(tmp_path)
    with pytest.raises(ValueError, match="escapes"):
        catalog.feed_path(catalog.series()[0])


def test_http_endpoints_without_data(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("STL_DATA_DIR", raising=False)
    from nexus_analytics.main import app

    client = TestClient(app)
    assert client.get("/v1/grid/status").json()["available"] is False
    assert client.post("/v1/grid/dataset", json={"team": "x"}).status_code == 409
