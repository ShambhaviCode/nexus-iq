"""Champion usage and draft tendencies."""

from __future__ import annotations

from collections import Counter, defaultdict

from ..models import ChampionCount, ChampionUsage, DraftTendencies, Match, Team
from .frames import other, team_matches
from .registry import define

define(
    "draft.first_pick_priority",
    "First-pick priority",
    definition="Champions the team takes with its first pick of the game.",
    inputs=["draft[] (ordered pick/ban sequence)"],
    method="For each game with a draft, the champion of the team's lowest-sequence PICK action; counted.",
    unit="count",
    missing_data="Games without a draft order (e.g. CSV imports) are excluded.",
)
define(
    "draft.bans",
    "Bans by / against",
    definition="Champions banned by the team and by its opponents.",
    inputs=["draft[] BAN actions", "teams[].bans"],
    method="Counts of BAN actions per side; when no draft order exists, teams[].bans is used.",
    unit="count",
    missing_data="Games with neither draft nor bans contribute no bans.",
)
define(
    "draft.champion_usage",
    "Champion usage",
    definition="Per champion: picks, wins when picked, bans by/against and roles played.",
    inputs=["teams[].players[].champion", "teams[].players[].role", "bans"],
    method="Counted over the team's games in the window.",
    unit="count",
    missing_data="Picks always exist; bans only where draft or bans are present.",
)

TOP_N = 20


def _bans(m: Match, team: Team) -> list[str]:
    if m.draft:
        return [a.champion for a in m.draft if a.action == "BAN" and a.side == team.side]
    return list(team.bans or [])


def _counts(c: Counter[str]) -> list[ChampionCount]:
    return [
        ChampionCount(champion=k, count=v)
        for k, v in sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[:TOP_N]
    ]


def draft_analysis(matches: list[Match], team_id: str) -> tuple[list[ChampionUsage], DraftTendencies]:
    picks: Counter[str] = Counter()
    wins: Counter[str] = Counter()
    roles: dict[str, set[str]] = defaultdict(set)
    bans_by: Counter[str] = Counter()
    bans_against: Counter[str] = Counter()
    first_picks: Counter[str] = Counter()
    blue: Counter[str] = Counter()
    red: Counter[str] = Counter()

    for m, t, _ in team_matches(matches, team_id):
        for p in t.players:
            picks[p.champion] += 1
            wins[p.champion] += int(t.won)
            roles[p.champion].add(p.role)
            (blue if t.side == "BLUE" else red)[p.champion] += 1
        bans_by.update(_bans(m, t))
        bans_against.update(_bans(m, m.team(other(t.side))))
        if m.draft:
            own = sorted(
                (a for a in m.draft if a.action == "PICK" and a.side == t.side), key=lambda a: a.sequence
            )
            if own:
                first_picks[own[0].champion] += 1

    champions = sorted(set(picks) | set(bans_by) | set(bans_against))
    usage = [
        ChampionUsage(
            champion=c,
            picks=picks[c],
            wins=wins[c],
            bans_by=bans_by[c],
            bans_against=bans_against[c],
            roles=sorted(roles[c]),
        )
        for c in champions
    ]
    usage.sort(key=lambda u: (-u.picks, -u.bans_against, -u.bans_by, u.champion))
    return usage, DraftTendencies(
        first_pick_priority=_counts(first_picks),
        blue_side_picks=_counts(blue),
        red_side_picks=_counts(red),
        bans_by=_counts(bans_by),
        bans_against=_counts(bans_against),
    )
