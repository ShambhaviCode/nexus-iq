"""Two-team comparison and head-to-head."""

from __future__ import annotations

from ..models import HeadToHead, Match
from .frames import find_team
from .registry import define

COMPARE_METRICS = [
    "results.win_rate",
    "results.win_rate_blue",
    "results.win_rate_red",
    "objectives.first_blood_rate",
    "objectives.first_tower_rate",
    "objectives.first_dragon_rate",
    "objectives.dragon_share",
    "objectives.baron_share",
    "objectives.void_grub_share",
    "economy.gold_diff_at_10",
    "economy.gold_diff_at_15",
    "economy.comeback_rate",
    "economy.throw_rate",
    "tempo.avg_duration_wins",
    "tempo.kills_per_minute",
]

define(
    "compare.head_to_head",
    "Head-to-head record",
    definition="Games in which the two teams played each other, and who won.",
    inputs=["teams[].won"],
    method="Count of games containing both teams; wins per team.",
    unit="count",
    missing_data="Zero games when the teams never met in the supplied matches.",
)


def head_to_head(matches: list[Match], a: str, b: str) -> HeadToHead:
    games = []
    wins_a = wins_b = 0
    for m in sorted(matches, key=lambda m: (m.played_at, m.match_id)):
        ta, tb = find_team(m, a), find_team(m, b)
        if ta is None or tb is None:
            continue
        games.append(m.match_id)
        wins_a += int(ta.won)
        wins_b += int(tb.won)
    return HeadToHead(games=len(games), wins_a=wins_a, wins_b=wins_b, match_ids=games)
