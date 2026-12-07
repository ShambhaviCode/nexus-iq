"""Convert one GRID League of Legends series feed into canonical NEXUS IQ matches (one per game).

Everything here is derived from the feed itself:

* Final box scores, objectives, draft and winners come from the last full ``seriesState`` of a session.
* Event times use the game clock carried on each event's (partial) ``seriesState``.
* Team gold at minute N is the sum of each player's latest ``totalMoneyEarned`` seen up to that minute.
* GRID does not label roles, so roles are inferred: the jungler has the most neutral-monster kills, and the
  laners are assigned by where they stood between 1:30 and 14:00 (top / mid / bot lane geometry), with the
  lower-CS bot laner as support. Every inferred role is reported as an ``info`` issue.
"""

from __future__ import annotations

import json
import math
from collections import defaultdict
from collections.abc import Iterable, Iterator
from itertools import permutations
from pathlib import Path
from typing import Any

import zstandard

from .catalog import GridSeries

DRAKES = {
    "slayOceanDrake": "OCEAN",
    "slayCloudDrake": "CLOUD",
    "slayHextechDrake": "HEXTECH",
    "slayInfernalDrake": "INFERNAL",
    "slayChemtechDrake": "CHEMTECH",
    "slayMountainDrake": "MOUNTAIN",
}
OBJECTIVE_EVENTS = {
    "slayElderDragon": "ELDER",
    "slayRiftHerald": "HERALD",
    "slayVoidGrub": "VOID_GRUBS",
    "slayBaron": "BARON",
}
FORMATS = {"best-of-1": "BO1", "best-of-3": "BO3", "best-of-5": "BO5"}
LANE_WINDOW = (90, 840)
MAX_GAME_SECONDS = 2 * 60 * 60
MAX_CLOCK_JUMP = 300
MAP_MAX_X, MAP_MAX_Y = 15000.0, 14700.0


def read_envelopes(path: Path) -> Iterator[dict[str, Any]]:
    with zstandard.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def lane_of(x: float, y: float) -> str | None:
    """Summoner's Rift: blue base bottom-left, red base top-right. Ignore points inside either base."""
    if x + y < 4500 or x + y > (MAP_MAX_X + MAP_MAX_Y) - 4500:
        return None
    d_top = min(x, MAP_MAX_Y - y)
    d_bot = min(y, MAP_MAX_X - x)
    d_mid = abs(x - y) / math.sqrt(2)
    best = min((d_top, "top"), (d_mid, "mid"), (d_bot, "bot"))
    return best[1] if best[0] < 2500 else None


def _objective_counts(objectives: Iterable[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {o["type"]: o for o in objectives or []}


def _count(objs: dict[str, dict[str, Any]], key: str) -> int:
    return int(objs.get(key, {}).get("completionCount", 0) or 0)


def _first(objs: dict[str, dict[str, Any]], key: str) -> bool:
    return bool(objs.get(key, {}).get("completedFirst", False))


def _cs(unit_kills: Iterable[dict[str, Any]] | None) -> int | None:
    if unit_kills is None:
        return None
    by = {u.get("unitName"): int(u.get("count", 0) or 0) for u in unit_kills}
    return by.get("minion", 0) + by.get("neutralMinion", 0)


def _neutral(unit_kills: Iterable[dict[str, Any]] | None) -> int:
    return next(
        (int(u.get("count", 0) or 0) for u in unit_kills or [] if u.get("unitName") == "neutralMinion"), 0
    )


def _minions(unit_kills: Iterable[dict[str, Any]] | None) -> int:
    return next((int(u.get("count", 0) or 0) for u in unit_kills or [] if u.get("unitName") == "minion"), 0)


class _GameTrack:
    """Per-game state accumulated while streaming the feed."""

    def __init__(self) -> None:
        self.clock = 0
        self.events: list[dict[str, Any]] = []
        self.player_side: dict[str, str] = {}
        self.player_gold: dict[str, int] = {}
        self.player_cs: dict[str, int] = {}
        # Minute 0: nobody has earned gold yet (GRID's totalMoneyEarned starts at 0).
        self.minute_snapshots: dict[int, tuple[dict[str, int], dict[str, int]]] = {0: ({}, {})}
        self.lanes: dict[str, defaultdict[str, int]] = defaultdict(lambda: defaultdict(int))

    def advance(self, clock: int) -> None:
        # GRID feeds occasionally carry a corrupt clock reading (e.g. 498297s); a real game never jumps
        # minutes ahead between consecutive events or runs past two hours, so such readings are ignored.
        if clock < self.clock or clock > MAX_GAME_SECONDS or clock - self.clock > MAX_CLOCK_JUMP:
            return
        for minute in range(self.clock // 60 + 1, clock // 60 + 1):
            self.minute_snapshots[minute] = (dict(self.player_gold), dict(self.player_cs))
        self.clock = clock

    def observe_player(self, state: dict[str, Any]) -> None:
        pid = state.get("id")
        if not pid:
            return
        side = state.get("side")
        if side in ("blue", "red"):
            self.player_side[pid] = side
        game = state.get("game") or {}
        if isinstance(game.get("totalMoneyEarned"), (int, float)):
            self.player_gold[pid] = int(game["totalMoneyEarned"])
        cs = _cs(game.get("unitKills"))
        if cs is not None:
            self.player_cs[pid] = cs
        pos = game.get("position")
        if pos and LANE_WINDOW[0] <= self.clock <= LANE_WINDOW[1]:
            lane = lane_of(float(pos.get("x", 0)), float(pos.get("y", 0)))
            if lane:
                self.lanes[pid][lane] += 1

    def team_gold_at(self, minute: int, sides: dict[str, str]) -> tuple[int, int] | None:
        snap = self.minute_snapshots.get(minute)
        if not snap:
            return None
        gold = snap[0]
        blue = sum(v for p, v in gold.items() if sides.get(p) == "blue")
        red = sum(v for p, v in gold.items() if sides.get(p) == "red")
        return blue, red


def _event_side(e: dict[str, Any]) -> str | None:
    actor_state = (e.get("actor") or {}).get("state") or {}
    side = actor_state.get("side")
    if side in ("blue", "red"):
        return side
    return None


def _structure_side_destroyed_by(target_id: str) -> str | None:
    if target_id.startswith("blue-"):
        return "red"
    if target_id.startswith("red-"):
        return "blue"
    return None


def _record_event(track: _GameTrack, e: dict[str, Any]) -> None:
    etype: str = e["type"]
    target = e.get("target") or {}
    if etype == "player-killed-player":
        side = _event_side(e)
        if side:
            track.events.append({"timestampSeconds": track.clock, "type": "KILL", "side": side.upper()})
        return
    if etype.endswith("-destroyed-tower") or etype.endswith("-destroyed-fortifier"):
        side = _structure_side_destroyed_by(str(target.get("id", ""))) or _event_side(e)
        if side:
            kind = "TOWER" if etype.endswith("tower") else "INHIBITOR"
            track.events.append({"timestampSeconds": track.clock, "type": kind, "side": side.upper()})
        return
    if etype.startswith("player-completed-"):
        objective = etype.removeprefix("player-completed-")
        side = _event_side(e)
        if not side:
            return
        if objective in DRAKES:
            track.events.append(
                {
                    "timestampSeconds": track.clock,
                    "type": "DRAGON",
                    "side": side.upper(),
                    "subtype": DRAKES[objective],
                }
            )
        elif objective in OBJECTIVE_EVENTS:
            track.events.append(
                {"timestampSeconds": track.clock, "type": OBJECTIVE_EVENTS[objective], "side": side.upper()}
            )


def infer_roles(
    players: list[dict[str, Any]], lanes: dict[str, dict[str, int]]
) -> tuple[dict[str, str], bool]:
    """Returns (player id -> role, used_lane_positions)."""
    if len(players) != 5:
        order = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]
        return {p["id"]: order[i % 5] for i, p in enumerate(players)}, False
    jungler = max(players, key=lambda p: (_neutral(p.get("unitKills")), p["id"]))
    rest = [p for p in players if p is not jungler]

    def frac(p: dict[str, Any], lane: str) -> float:
        votes = lanes.get(p["id"], {})
        total = sum(votes.values())
        return votes.get(lane, 0) / total if total else 0.0

    have_positions = any(sum(lanes.get(p["id"], {}).values()) >= 5 for p in rest)
    best: tuple[float, tuple[Any, ...]] | None = None
    for top, mid, bot, sup in permutations(rest, 4):
        score = frac(top, "top") + frac(mid, "mid") + frac(bot, "bot") + frac(sup, "bot")
        score += 0.6 if _minions(bot.get("unitKills")) > _minions(sup.get("unitKills")) else 0.0
        # Without positions, the support is reliably the lowest-CS laner.
        if not have_positions:
            score += (
                1.0
                if _minions(sup.get("unitKills")) == min(_minions(p.get("unitKills")) for p in rest)
                else 0.0
            )
        if best is None or score > best[0]:
            best = (score, (top, mid, bot, sup))
    assert best is not None
    top, mid, bot, sup = best[1]
    roles = {
        jungler["id"]: "JUNGLE",
        top["id"]: "TOP",
        mid["id"]: "MID",
        bot["id"]: "BOTTOM",
        sup["id"]: "SUPPORT",
    }
    return roles, have_positions


def _session_slices(path: Path) -> Iterator[list[dict[str, Any]]]:
    """Yields the envelopes of each feed session (a file can contain two)."""
    session: list[dict[str, Any]] = []
    for env in read_envelopes(path):
        if any(e.get("type") == "grid-started-feed" for e in env.get("events", [])) and session:
            yield session
            session = []
        session.append(env)
    if session:
        yield session


def convert_series(path: Path, series: GridSeries) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Returns (canonical matches, quality issues) for one GRID series file."""
    matches: list[dict[str, Any]] = []
    issues: list[dict[str, Any]] = []
    for session in _session_slices(path):
        tracks: dict[str, _GameTrack] = defaultdict(_GameTrack)
        final: dict[str, Any] | None = None
        current: str | None = None
        for env in session:
            for e in env.get("events", []):
                state = e.get("seriesState") or {}
                if e.get("includesFullState") and state.get("games") is not None:
                    final = state
                games = state.get("games") or []
                game = games[-1] if games else {}
                gid = game.get("id") or current
                if not gid:
                    continue
                current = gid
                track = tracks[gid]
                clock = (game.get("clock") or {}).get("currentSeconds")
                if isinstance(clock, (int, float)):
                    track.advance(int(clock))
                for part in ("actor", "target"):
                    obj = e.get(part) or {}
                    if obj.get("type") == "player" and obj.get("state"):
                        track.observe_player(obj["state"])
                _record_event(track, e)
        if final is None:
            continue
        if final.get("valid") is False:
            issues.append(
                _issue(
                    "warning",
                    "GRID_SESSION_INVALID",
                    f"GRID marked series {series.series_id} invalid; skipped.",
                    series,
                )
            )
            continue
        fmt = FORMATS.get(str(final.get("format", "")))
        for game in final.get("games") or []:
            if not game.get("finished"):
                continue
            match, game_issues = _canonical_game(game, fmt, series, tracks.get(game["id"]) or _GameTrack())
            issues.extend(game_issues)
            if match:
                matches.append(match)
    return matches, issues


def _issue(
    severity: str, code: str, message: str, series: GridSeries, match_id: str | None = None
) -> dict[str, Any]:
    return {
        "severity": severity,
        "code": code,
        "message": message,
        "path": f"grid:{series.series_id}",
        "matchExternalId": match_id,
    }


def _canonical_game(
    game: dict[str, Any], fmt: str | None, series: GridSeries, track: _GameTrack
) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    issues: list[dict[str, Any]] = []
    ext_id = f"GRID-{game['id']}"
    teams = game.get("teams") or []
    if len(teams) != 2 or {t.get("side") for t in teams} != {"blue", "red"}:
        return None, [
            _issue(
                "warning",
                "GRID_GAME_SHAPE",
                "Game skipped: expected one blue and one red team.",
                series,
                ext_id,
            )
        ]
    duration = int((game.get("clock") or {}).get("currentSeconds") or 0)
    if duration <= 0:
        return None, [_issue("warning", "GRID_NO_DURATION", "Game skipped: no game clock.", series, ext_id)]

    sides = {t["id"]: t["side"] for t in teams}
    player_sides = {p["id"]: t["side"] for t in teams for p in t.get("players") or []}
    team_objectives = {t["id"]: _objective_counts(t.get("objectives")) for t in teams}

    def first_for(key: str) -> dict[str, bool]:
        return {tid: _first(objs, key) for tid, objs in team_objectives.items()}

    first_dragon: dict[str, bool] = dict.fromkeys(sides, False)
    dragon_events = sorted(
        (ev for ev in track.events if ev["type"] == "DRAGON"), key=lambda ev: ev["timestampSeconds"]
    )
    if dragon_events:
        winner_side = dragon_events[0]["side"].lower()
        first_dragon = {tid: side == winner_side for tid, side in sides.items()}

    for t in teams:
        # Substitutes and placeholders without a champion did not play this game.
        t["players"] = [p for p in t.get("players") or [] if (p.get("character") or {}).get("name")]

    canonical_teams = []
    for t in teams:
        objs = team_objectives[t["id"]]
        roles, used_positions = infer_roles(t.get("players") or [], track.lanes)
        if not used_positions:
            issues.append(
                _issue(
                    "info",
                    "GRID_ROLES_FROM_CS",
                    f"{t.get('name')}: roles inferred from CS (no lane positions).",
                    series,
                    ext_id,
                )
            )
        players = []
        for p in t.get("players") or []:
            gold10 = track.minute_snapshots.get(10, ({}, {}))
            players.append(
                {
                    "playerId": str(p["id"]),
                    "handle": str(p.get("name") or p["id"]).strip(),
                    "role": roles[p["id"]],
                    "champion": (p.get("character") or {}).get("name") or "Unknown",
                    "kills": int(p.get("kills") or 0),
                    "deaths": int(p.get("deaths") or 0),
                    "assists": int(p.get("killAssistsGiven") or 0),
                    "cs": _cs(p.get("unitKills")),
                    "gold": int(p["totalMoneyEarned"])
                    if isinstance(p.get("totalMoneyEarned"), (int, float))
                    else None,
                    "damageToChampions": None,
                    "visionScore": int(p["visionScore"])
                    if isinstance(p.get("visionScore"), (int, float))
                    else None,
                    "csAt10": gold10[1].get(p["id"]) if duration >= 600 else None,
                    "goldAt10": gold10[0].get(p["id"]) if duration >= 600 else None,
                }
            )
        order = {"TOP": 0, "JUNGLE": 1, "MID": 2, "BOTTOM": 3, "SUPPORT": 4}
        players.sort(key=lambda pl: order[pl["role"]])

        def gold_at(minute: int, side: str = t["side"]) -> int | None:
            if duration < minute * 60:
                return None
            pair = track.team_gold_at(minute, player_sides)
            return None if pair is None else (pair[0] if side == "blue" else pair[1])

        canonical_teams.append(
            {
                "side": t["side"].upper(),
                "teamId": str(t["id"]),
                "name": str(t.get("name") or t["id"]).strip(),
                "won": bool(t.get("won")),
                "stats": {
                    "kills": int(t.get("kills") or 0),
                    "deaths": int(t.get("deaths") or 0),
                    "towers": _count(objs, "destroyTower"),
                    "inhibitors": _count(objs, "destroyFortifier"),
                    "dragons": sum(_count(objs, k) for k in DRAKES),
                    "heralds": _count(objs, "slayRiftHerald"),
                    "voidGrubs": _count(objs, "slayVoidGrub"),
                    "barons": _count(objs, "slayBaron"),
                    "elders": _count(objs, "slayElderDragon"),
                    "firstBlood": bool(t.get("firstKill")),
                    "firstTower": first_for("destroyTower")[t["id"]],
                    "firstDragon": first_dragon[t["id"]],
                    "firstHerald": first_for("slayRiftHerald")[t["id"]],
                    "firstBaron": first_for("slayBaron")[t["id"]],
                    "goldAt10": gold_at(10),
                    "goldAt15": gold_at(15),
                    "goldAt20": gold_at(20),
                    "totalGold": int(t["totalMoneyEarned"])
                    if isinstance(t.get("totalMoneyEarned"), (int, float))
                    else None,
                },
                "players": players,
                "bans": [
                    (a.get("draftable") or {}).get("name")
                    for a in game.get("draftActions") or []
                    if a.get("type") == "ban" and (a.get("drafter") or {}).get("id") == t["id"]
                ],
            }
        )

    if sum(1 for t in canonical_teams if t["won"]) != 1:
        return None, [
            *issues,
            _issue("warning", "GRID_NO_WINNER", "Game skipped: no single winner.", series, ext_id),
        ]

    canonical_teams.sort(key=lambda t: 0 if t["side"] == "BLUE" else 1)
    draft = [
        {
            "sequence": int(a.get("sequenceNumber") or i + 1),
            "side": sides.get((a.get("drafter") or {}).get("id"), "blue").upper(),
            "action": "BAN" if a.get("type") == "ban" else "PICK",
            "champion": (a.get("draftable") or {}).get("name") or "Unknown",
        }
        for i, a in enumerate(game.get("draftActions") or [])
        if (a.get("drafter") or {}).get("id") in sides
    ]
    timeline = []
    for minute in range(0, duration // 60 + 1):
        pair = track.team_gold_at(minute, player_sides)
        if pair:
            timeline.append({"minute": minute, "blue": pair[0], "red": pair[1]})

    match = {
        "externalId": ext_id,
        "tournament": {"name": series.event, "season": series.season, "region": series.league},
        "series": (
            {
                "externalId": f"GRID-S-{series.series_id}",
                "format": fmt,
                "gameNumber": int(game.get("sequenceNumber") or 1),
            }
            if fmt and 1 <= int(game.get("sequenceNumber") or 1) <= 5
            else None
        ),
        "patch": str((game.get("titleVersion") or {}).get("name") or "unknown"),
        "playedAt": str(game.get("startedAt") or series.scheduled_start),
        "durationSeconds": duration,
        "teams": canonical_teams,
        "draft": draft or None,
        "goldTimeline": timeline or None,
        # Events stamped after the final game clock are post-game feed noise (respawns after the nexus).
        "events": sorted(
            (ev for ev in track.events if ev["timestampSeconds"] <= duration),
            key=lambda ev: ev["timestampSeconds"],
        )
        or None,
    }
    return match, issues
