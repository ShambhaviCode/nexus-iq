"""Semantic validation shared by JSON and CSV import.

Every rule yields QualityIssues. Severity semantics (contract §3):
- error: the match is unusable and is excluded from the normalised output;
- warning: the match is kept but something is inconsistent or unusual;
- info: coverage notes (e.g. no event timeline) that limit which metrics can use the match.
"""

from __future__ import annotations

from collections.abc import Iterable
from itertools import pairwise
from typing import Any

from pydantic import ValidationError

from ..models import ROLES, Match, QualityIssue

# Standard professional draft order (20 actions).
STANDARD_DRAFT_ORDER: tuple[tuple[str, str], ...] = (
    *(("BLUE", "BAN"), ("RED", "BAN")) * 3,
    ("BLUE", "PICK"),
    ("RED", "PICK"),
    ("RED", "PICK"),
    ("BLUE", "PICK"),
    ("BLUE", "PICK"),
    ("RED", "PICK"),
    *(("RED", "BAN"), ("BLUE", "BAN")) * 2,
    ("RED", "PICK"),
    ("BLUE", "PICK"),
    ("BLUE", "PICK"),
    ("RED", "PICK"),
)

SHORT_GAME_SECONDS = 15 * 60


def issue(severity: str, code: str, message: str, path: str, external_id: str | None = None) -> QualityIssue:
    return QualityIssue(
        severity=severity,  # type: ignore[arg-type]
        code=code,
        message=message,
        path=path,
        match_external_id=external_id,
    )


def schema_issues(err: ValidationError, base_path: str, external_id: str | None) -> list[QualityIssue]:
    out: list[QualityIssue] = []
    for e in err.errors(include_url=False):
        loc = ".".join(str(p) for p in e["loc"])
        out.append(
            issue(
                "error",
                "schema_violation",
                f"{loc or '(root)'}: {e['msg']}",
                f"{base_path}.{loc}" if loc else base_path,
                external_id,
            )
        )
    return out


def external_id_of(raw: Any) -> str | None:
    if isinstance(raw, dict):
        value = raw.get("externalId", raw.get("external_id"))
        return str(value) if value is not None else None
    return None


def semantic_issues(m: Match, path: str) -> list[QualityIssue]:
    """All semantic checks for one schema-valid match."""
    ext = m.external_id
    out: list[QualityIssue] = []

    def add(severity: str, code: str, message: str, sub: str = "") -> None:
        out.append(issue(severity, code, message, f"{path}{sub}", ext))

    # --- teams and rosters
    if len(m.teams) != 2:
        add("error", "invalid_team_count", f"expected exactly 2 teams, found {len(m.teams)}", ".teams")
        return out
    sides = sorted(t.side for t in m.teams)
    if sides != ["BLUE", "RED"]:
        add("error", "invalid_sides", f"teams must be one BLUE and one RED, found {sides}", ".teams")
        return out
    winners = [t for t in m.teams if t.won]
    if len(winners) != 1:
        add("error", "invalid_result", f"exactly one team must have won=true, found {len(winners)}", ".teams")
    if m.teams[0].key == m.teams[1].key:
        add("error", "same_team_both_sides", "the same team appears on both sides", ".teams")

    for ti, team in enumerate(m.teams):
        tp = f".teams[{ti}]"
        if len(team.players) != 5:
            add(
                "error", "invalid_roster_size", f"{team.side} has {len(team.players)} players, expected 5", tp
            )
            continue
        roles = [p.role for p in team.players]
        if sorted(roles) != sorted(ROLES):
            dup = sorted({r for r in roles if roles.count(r) > 1})
            add("error", "duplicate_role", f"{team.side} roles must be unique (duplicated: {dup})", tp)

    picked = [p.champion for t in m.teams for p in t.players]
    dup_champs = sorted({c for c in picked if picked.count(c) > 1})
    if dup_champs:
        add(
            "error",
            "duplicate_champion",
            f"champion picked more than once in the game: {dup_champs}",
            ".teams",
        )

    # --- first-objective flags: at most one team can claim each "first"
    for flag in ("first_blood", "first_tower", "first_dragon", "first_herald", "first_baron"):
        claims = [t.side for t in m.teams if getattr(t.stats, flag) is True]
        if len(claims) > 1:
            add("error", "conflicting_first_objective", f"both teams claim {flag}", ".teams")

    # --- draft
    if m.draft is not None:
        draft = m.draft
        if len(draft) > 20:
            add("error", "draft_too_long", f"draft has {len(draft)} actions, maximum is 20", ".draft")
        seqs = [a.sequence for a in draft]
        if sorted(seqs) != list(range(1, len(draft) + 1)):
            add(
                "error",
                "draft_sequence_invalid",
                "draft sequence numbers must be 1..N without gaps/repeats",
                ".draft",
            )
        champs = [a.champion for a in draft]
        draft_dups = sorted({c for c in champs if champs.count(c) > 1})
        if draft_dups:
            add(
                "error",
                "draft_duplicate_champion",
                f"champion appears twice in the draft: {draft_dups}",
                ".draft",
            )
        ordered = sorted(draft, key=lambda a: a.sequence)
        for team in m.teams:
            draft_picks = sorted(a.champion for a in ordered if a.action == "PICK" and a.side == team.side)
            roster = sorted(p.champion for p in team.players)
            if len(draft_picks) == 5 and draft_picks != roster:
                add(
                    "error",
                    "draft_roster_mismatch",
                    f"{team.side} draft picks {draft_picks} do not match roster champions {roster}",
                    ".draft",
                )
        if len(draft) < 20:
            add("warning", "incomplete_draft", f"draft has {len(draft)} of 20 actions", ".draft")
        elif tuple((a.side, a.action) for a in ordered) != STANDARD_DRAFT_ORDER:
            add("info", "nonstandard_draft_order", "draft does not follow the standard pro order", ".draft")
    else:
        add("info", "missing_draft", "no draft order: draft-order metrics will exclude this game", ".draft")

    # --- gold timeline
    if m.gold_timeline is not None:
        minutes = [f.minute for f in m.gold_timeline]
        if any(b <= a for a, b in pairwise(minutes)):
            add(
                "error",
                "gold_timeline_not_monotonic",
                "gold timeline minutes must strictly increase",
                ".goldTimeline",
            )
        else:
            if minutes and minutes[-1] * 60 > m.duration_seconds + 60:
                add(
                    "error",
                    "gold_timeline_exceeds_duration",
                    f"gold timeline reaches minute {minutes[-1]} but the game lasted {m.duration_seconds}s",
                    ".goldTimeline",
                )
            if minutes and (minutes[0] != 0 or minutes[-1] - minutes[0] + 1 != len(minutes)):
                add(
                    "warning",
                    "gold_timeline_gaps",
                    "gold timeline is not contiguous from minute 0",
                    ".goldTimeline",
                )
    else:
        add(
            "info", "missing_gold_timeline", "no gold timeline: gold-curve metrics will exclude this game", ""
        )

    # --- events
    if m.events is not None:
        late = [e for e in m.events if e.timestamp_seconds > m.duration_seconds]
        if late:
            add(
                "error",
                "event_after_game_end",
                f"{len(late)} event(s) after the game ended at {m.duration_seconds}s",
                ".events",
            )
        else:
            for team in m.teams:
                for stat, etype in (("dragons", "DRAGON"), ("barons", "BARON"), ("towers", "TOWER")):
                    declared = getattr(team.stats, stat)
                    counted = sum(1 for e in m.events if e.type == etype and e.side == team.side)
                    if declared is not None and declared != counted:
                        add(
                            "warning",
                            "stats_event_mismatch",
                            f"{team.side} stats.{stat}={declared} but {counted} {etype} events",
                            ".events",
                        )
    else:
        add(
            "info", "missing_events", "no event timeline: objective-timing metrics will exclude this game", ""
        )

    if m.duration_seconds < SHORT_GAME_SECONDS:
        add("warning", "very_short_game", f"game lasted only {m.duration_seconds}s (remake or forfeit?)", "")
    return out


def has_error(issues: Iterable[QualityIssue]) -> bool:
    return any(i.severity == "error" for i in issues)
