"""Assembles contract responses from the metric modules."""

from __future__ import annotations

import polars as pl

from .metrics.compare import COMPARE_METRICS, head_to_head
from .metrics.draft import draft_analysis
from .metrics.frames import player_game_frame, team_game_frame, team_matches
from .metrics.macro import macro_analysis
from .metrics.player import player_summaries
from .metrics.team import team_metrics
from .models import (
    ComparedTeam,
    Match,
    MatchBrief,
    Record,
    TeamComparison,
    TeamMacroReport,
    TeamScoutingReport,
    Window,
)

RECENT_MATCHES = 10


class TeamNotFoundError(LookupError):
    def __init__(self, team_id: str):
        super().__init__(f"team {team_id!r} does not appear in any supplied match")
        self.team_id = team_id


def _require(matches: list[Match], team_id: str):
    played = team_matches(matches, team_id)
    if not played:
        raise TeamNotFoundError(team_id)
    return played


def scouting_report(matches: list[Match], team_id: str) -> TeamScoutingReport:
    played = _require(matches, team_id)
    df = team_game_frame(matches, team_id)
    champions, draft = draft_analysis(matches, team_id)
    wins = int(df["won"].sum())
    recent = []
    for m, t, o in reversed(played[-RECENT_MATCHES:]):
        gd = df.filter(pl.col("match_id") == m.match_id)["gd15"][0]
        recent.append(
            MatchBrief(
                match_id=m.match_id,
                opponent=o.name,
                side=t.side,
                won=t.won,
                duration_seconds=m.duration_seconds,
                played_at=m.played_at,
                gold_diff_at15=gd,
            )
        )
    return TeamScoutingReport(
        team_id=team_id,
        team_name=played[-1][1].name,
        window=Window(
            games=len(played),
            from_=played[0][0].played_at,
            to=played[-1][0].played_at,
            patches=sorted(
                {m.patch for m, _, _ in played}, key=lambda p: tuple(int(x) for x in p.split("."))
            ),
        ),
        record=Record(wins=wins, losses=len(played) - wins),
        metrics=team_metrics(df),
        players=player_summaries(player_game_frame(matches, team_id)),
        champions=champions,
        draft=draft,
        recent_matches=recent,
    )


def macro_report(matches: list[Match], team_id: str) -> TeamMacroReport:
    _require(matches, team_id)
    df = team_game_frame(matches, team_id)
    curve, timings, phases, summary = macro_analysis(matches, team_id, df)
    return TeamMacroReport(
        team_id=team_id, gold_diff_curve=curve, objective_timings=timings, phases=phases, metrics=summary
    )


def comparison(matches: list[Match], team_ids: list[str]) -> TeamComparison:
    teams = []
    for tid in team_ids:
        played = _require(matches, tid)
        metrics = [m for m in team_metrics(team_game_frame(matches, tid)) if m.metric_id in COMPARE_METRICS]
        metrics.sort(key=lambda m: COMPARE_METRICS.index(m.metric_id))
        teams.append(ComparedTeam(team_id=tid, team_name=played[-1][1].name, metrics=metrics))
    return TeamComparison(teams=teams, head_to_head=head_to_head(matches, team_ids[0], team_ids[1]))
