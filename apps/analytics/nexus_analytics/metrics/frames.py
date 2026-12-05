"""Per-game frames from a team's perspective. Every metric aggregates over these frames.

A team is identified by `Team.key` (DB teamId when the API sends data, otherwise the team name).
Values that are absent in the source stay null — nothing is estimated.
"""

from __future__ import annotations

from datetime import UTC
from typing import Any

import polars as pl

from ..models import Match, Side, Team

TEAM_GAME_SCHEMA: dict[str, Any] = {
    "match_id": pl.String,
    "played_at": pl.Datetime(time_zone="UTC"),
    "patch": pl.String,
    "series_id": pl.String,
    "side": pl.String,
    "won": pl.Boolean,
    "opponent": pl.String,
    "opponent_key": pl.String,
    "duration_s": pl.Int64,
    "minutes": pl.Float64,
    "kills": pl.Int64,
    "opp_kills": pl.Int64,
    "first_blood": pl.Boolean,
    "first_tower": pl.Boolean,
    "first_dragon": pl.Boolean,
    "first_herald": pl.Boolean,
    "first_baron": pl.Boolean,
    "dragons": pl.Int64,
    "opp_dragons": pl.Int64,
    "barons": pl.Int64,
    "opp_barons": pl.Int64,
    "heralds": pl.Int64,
    "opp_heralds": pl.Int64,
    "void_grubs": pl.Int64,
    "opp_void_grubs": pl.Int64,
    "towers": pl.Int64,
    "opp_towers": pl.Int64,
    "gd10": pl.Int64,
    "gd15": pl.Int64,
    "gd20": pl.Int64,
    "has_timeline": pl.Boolean,
    "has_events": pl.Boolean,
}

PLAYER_GAME_SCHEMA: dict[str, Any] = {
    "match_id": pl.String,
    "player_key": pl.String,
    "player_id": pl.String,
    "handle": pl.String,
    "role": pl.String,
    "champion": pl.String,
    "won": pl.Boolean,
    "minutes": pl.Float64,
    "kills": pl.Int64,
    "deaths": pl.Int64,
    "assists": pl.Int64,
    "cs": pl.Int64,
    "gold": pl.Int64,
    "damage": pl.Int64,
    "vision": pl.Int64,
    "cs_at10": pl.Int64,
    "team_kills": pl.Int64,
    "team_gold": pl.Int64,
    "team_damage": pl.Int64,
    "opp_cs_at10": pl.Int64,
}


def other(side: Side) -> Side:
    return "RED" if side == "BLUE" else "BLUE"


def find_team(match: Match, team_id: str) -> Team | None:
    return next((t for t in match.teams if t.key == team_id), None)


def team_matches(matches: list[Match], team_id: str) -> list[tuple[Match, Team, Team]]:
    """(match, team, opponent) for every match the team played, oldest first."""
    out = []
    for m in matches:
        t = find_team(m, team_id)
        if t is not None:
            out.append((m, t, m.team(other(t.side))))
    out.sort(key=lambda x: (x[0].played_at, x[0].match_id))
    return out


def team_kills(team: Team) -> int:
    """Declared team kills, or the sum of the five players' kills (always present in the contract)."""
    return team.stats.kills if team.stats.kills is not None else sum(p.kills for p in team.players)


def gold_diff_at(match: Match, team: Team, opp: Team, minute: int) -> int | None:
    """Team gold minus opponent gold at `minute`: from declared stats, else from the gold timeline frame."""
    own = getattr(team.stats, f"gold_at{minute}")
    theirs = getattr(opp.stats, f"gold_at{minute}")
    if own is not None and theirs is not None:
        return own - theirs
    if match.gold_timeline:
        frame = next((f for f in match.gold_timeline if f.minute == minute), None)
        if frame is not None:
            blue_minus_red = frame.blue - frame.red
            return blue_minus_red if team.side == "BLUE" else -blue_minus_red
    return None


def team_game_frame(matches: list[Match], team_id: str) -> pl.DataFrame:
    rows = []
    for m, t, o in team_matches(matches, team_id):
        rows.append(
            {
                "match_id": m.match_id,
                "played_at": m.played_at.astimezone(UTC),
                "patch": m.patch,
                "series_id": m.series.external_id if m.series else None,
                "side": t.side,
                "won": t.won,
                "opponent": o.name,
                "opponent_key": o.key,
                "duration_s": m.duration_seconds,
                "minutes": m.duration_seconds / 60.0,
                "kills": team_kills(t),
                "opp_kills": team_kills(o),
                "first_blood": t.stats.first_blood,
                "first_tower": t.stats.first_tower,
                "first_dragon": t.stats.first_dragon,
                "first_herald": t.stats.first_herald,
                "first_baron": t.stats.first_baron,
                "dragons": t.stats.dragons,
                "opp_dragons": o.stats.dragons,
                "barons": t.stats.barons,
                "opp_barons": o.stats.barons,
                "heralds": t.stats.heralds,
                "opp_heralds": o.stats.heralds,
                "void_grubs": t.stats.void_grubs,
                "opp_void_grubs": o.stats.void_grubs,
                "towers": t.stats.towers,
                "opp_towers": o.stats.towers,
                "gd10": gold_diff_at(m, t, o, 10),
                "gd15": gold_diff_at(m, t, o, 15),
                "gd20": gold_diff_at(m, t, o, 20),
                "has_timeline": m.gold_timeline is not None,
                "has_events": m.events is not None,
            }
        )
    return pl.DataFrame(rows, schema=TEAM_GAME_SCHEMA)


def player_game_frame(matches: list[Match], team_id: str) -> pl.DataFrame:
    rows = []
    for m, t, o in team_matches(matches, team_id):
        tk = team_kills(t)
        golds = [p.gold for p in t.players]
        dmgs = [p.damage_to_champions for p in t.players]
        team_gold = sum(g for g in golds if g is not None) if all(g is not None for g in golds) else None
        team_dmg = sum(d for d in dmgs if d is not None) if all(d is not None for d in dmgs) else None
        lane_opp = {p.role: p for p in o.players}
        for p in t.players:
            opp = lane_opp.get(p.role)
            rows.append(
                {
                    "match_id": m.match_id,
                    "player_key": p.player_id or p.handle,
                    "player_id": p.player_id,
                    "handle": p.handle,
                    "role": p.role,
                    "champion": p.champion,
                    "won": t.won,
                    "minutes": m.duration_seconds / 60.0,
                    "kills": p.kills,
                    "deaths": p.deaths,
                    "assists": p.assists,
                    "cs": p.cs,
                    "gold": p.gold,
                    "damage": p.damage_to_champions,
                    "vision": p.vision_score,
                    "cs_at10": p.cs_at10,
                    "team_kills": tk,
                    "team_gold": team_gold,
                    "team_damage": team_dmg,
                    "opp_cs_at10": opp.cs_at10 if opp else None,
                }
            )
    return pl.DataFrame(rows, schema=PLAYER_GAME_SCHEMA)
