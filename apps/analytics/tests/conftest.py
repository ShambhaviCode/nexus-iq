from __future__ import annotations

import copy
import json
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from nexus_analytics.models import Match

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "demo"
ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]
BLUE_CHAMPS = ["Aatrox", "Vi", "Ahri", "Jinx", "Leona"]
RED_CHAMPS = ["Gnar", "Sejuani", "Azir", "Ezreal", "Braum"]


def player(role: str, champ: str, handle: str, **kw: Any) -> dict[str, Any]:
    base = {
        "handle": handle,
        "role": role,
        "champion": champ,
        "kills": 1,
        "deaths": 1,
        "assists": 1,
        "cs": 300,
        "gold": 10000,
        "damageToChampions": 10000,
        "visionScore": 30,
        "csAt10": 80,
        "goldAt10": 3000,
    }
    base.update(kw)
    return base


def team(
    side: str, name: str, won: bool, champs: list[str], stats: dict[str, Any] | None = None
) -> dict[str, Any]:
    return {
        "side": side,
        "name": name,
        "won": won,
        "stats": stats or {},
        "players": [player(r, c, f"{name}-{r.lower()}") for r, c in zip(ROLES, champs, strict=True)],
    }


def make_match(
    ext: str,
    *,
    blue: str = "Alpha",
    red: str = "Beta",
    blue_won: bool = True,
    blue_stats: dict[str, Any] | None = None,
    red_stats: dict[str, Any] | None = None,
    duration: int = 1800,
    played_at: str = "2026-05-01T12:00:00Z",
    patch: str = "26.10",
    **extra: Any,
) -> dict[str, Any]:
    m = {
        "externalId": ext,
        "tournament": {"name": "Test Cup", "season": "2026"},
        "patch": patch,
        "playedAt": played_at,
        "durationSeconds": duration,
        "teams": [
            team("BLUE", blue, blue_won, BLUE_CHAMPS, blue_stats),
            team("RED", red, not blue_won, RED_CHAMPS, red_stats),
        ],
    }
    m.update(extra)
    return m


def standard_draft() -> list[dict[str, Any]]:
    from nexus_analytics.normalize.validation import STANDARD_DRAFT_ORDER

    bans = iter(["Ksante1", "Ban2", "Ban3", "Ban4", "Ban5", "Ban6", "Ban7", "Ban8", "Ban9", "Ban10"])
    picks = {"BLUE": iter(BLUE_CHAMPS), "RED": iter(RED_CHAMPS)}
    out = []
    for i, (side, action) in enumerate(STANDARD_DRAFT_ORDER, start=1):
        champ = next(bans) if action == "BAN" else next(picks[side])
        out.append({"sequence": i, "side": side, "action": action, "champion": champ})
    return out


def doc(*matches: dict[str, Any], demo: bool = False) -> str:
    return json.dumps(
        {
            "schemaVersion": "nexus.match-dataset/v1",
            "dataset": {"name": "t", "demo": demo},
            "matches": list(matches),
        }
    )


def parse(*raw: dict[str, Any]) -> list[Match]:
    return [Match.model_validate(copy.deepcopy(r)) for r in raw]


@cache
def _demo_text() -> str:
    return (FIXTURES / "demo-dataset.json").read_text(encoding="utf-8")


@pytest.fixture(scope="session")
def demo_text() -> str:
    return _demo_text()


@pytest.fixture(scope="session")
def demo_matches(demo_text: str) -> list[Match]:
    from nexus_analytics.normalize import normalize

    return normalize("json", demo_text).matches
