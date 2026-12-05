"""Macro analytics: gold-difference curve, objective timings and game-phase analysis."""

from __future__ import annotations

from typing import Any

import numpy as np
import polars as pl

from ..models import EVENT_TYPES, GoldDiffPoint, Match, MetricResult, ObjectiveTiming, Phase
from .base import ids, make_result, t_interval
from .frames import team_matches
from .registry import define
from .team import team_metrics

EARLY_END_S = 14 * 60
MID_END_S = 25 * 60
EARLY_OBJECTIVES = ("DRAGON", "VOID_GRUBS", "HERALD", "TOWER")
MID_OBJECTIVES = ("DRAGON", "HERALD", "TOWER", "BARON")
LATE_OBJECTIVES = ("DRAGON", "ELDER", "BARON", "INHIBITOR", "TOWER")

define(
    "macro.gold_diff_curve",
    "Gold difference curve",
    definition="Mean team-minus-opponent gold for each minute of game time, with a 95% confidence interval.",
    inputs=["goldTimeline"],
    method="Per minute: mean over games whose timeline includes that minute; 95% Student-t interval (SciPy). "
    "Later minutes only include games that lasted that long (survivorship), so n shrinks with time.",
    unit="gold",
    missing_data="Games without a gold timeline are excluded; lower/upper are null where n < 2.",
)
define(
    "macro.objective_timings",
    "Objective timings",
    definition="When the first objective of each type is taken in the team's games, and who takes it.",
    inputs=["events"],
    method="Per game with events: first event of each type (KILL = first blood). Median, 25th and 75th "
    "percentile of its timestamp; control rate = share of those first events taken by the team.",
    unit="seconds",
    missing_data="Games without an event timeline are excluded; types that never occurred report n=0.",
)
EARLY_GD = define(
    "macro.early_gold_diff_at_14",
    "Gold difference at 14:00",
    definition="Mean team gold lead at the end of the early game (14:00).",
    inputs=["goldTimeline"],
    method="mean(team - opponent gold) at the minute-14 timeline frame.",
    unit="gold",
    missing_data="Games without a minute-14 timeline frame are excluded.",
)
EARLY_LEAD = define(
    "macro.early_lead_rate",
    "Ahead at 14:00",
    definition="Share of games in which the team leads in gold at 14:00.",
    inputs=["goldTimeline"],
    method="games with gold diff at minute 14 > 0 / games with a minute-14 frame.",
    unit="ratio",
    missing_data="Games without a minute-14 timeline frame are excluded.",
)
MID_SWING = define(
    "macro.mid_gold_swing",
    "Mid-game gold swing",
    definition="Mean change in gold difference between 14:00 and 25:00.",
    inputs=["goldTimeline"],
    method="mean(gold diff at 25 - gold diff at 14) over games whose timeline reaches minute 25.",
    unit="gold",
    missing_data="Games that ended before 25:00 or lack a timeline are excluded.",
)
LATE_WIN = define(
    "macro.late_game_win_rate",
    "Win rate in long games",
    definition="Win rate in games lasting longer than 25:00.",
    inputs=["durationSeconds", "teams[].won"],
    method="wins / games with durationSeconds > 1500.",
    unit="ratio",
    missing_data="Null when no game in the window lasted beyond 25:00.",
)


def _objective_share_def(phase: str, types: tuple[str, ...], lo: int, hi: int | None) -> Any:
    span = f"{lo // 60}:00–{hi // 60}:00" if hi else f"after {lo // 60}:00"
    return define(
        f"macro.{phase}_objective_share",
        f"{phase.capitalize()}-game objective share",
        definition=f"Share of {', '.join(t.lower() for t in types)} events in the {span} window "
        "taken by the team.",
        inputs=["events"],
        method="team events / all events of those types in the window, over games with an event timeline.",
        unit="ratio",
        missing_data="Games without events are excluded; null if no such objective was taken in the window.",
    )


EARLY_OBJ = _objective_share_def("early", EARLY_OBJECTIVES, 0, EARLY_END_S)
MID_OBJ = _objective_share_def("mid", MID_OBJECTIVES, EARLY_END_S, MID_END_S)
LATE_OBJ = _objective_share_def("late", LATE_OBJECTIVES, MID_END_S, None)

PHASE_DEFINITIONS = {
    "early": "0:00–14:00 (laning). Gold difference at 14:00 and share of dragons, void grubs, heralds "
    "and towers taken before 14:00.",
    "mid": "14:00–25:00. Change in gold difference from 14:00 to 25:00 and share of dragons, heralds, "
    "towers and barons taken in that window.",
    "late": "After 25:00. Win rate in games lasting longer than 25:00 and share of dragons, elders, barons, "
    "inhibitors and towers taken after 25:00.",
}
MACRO_SUMMARY = [
    "economy.gold_diff_at_10",
    "economy.gold_diff_at_15",
    "economy.gold_diff_at_20",
    "economy.comeback_rate",
    "economy.throw_rate",
    "objectives.dragon_share",
    "objectives.baron_share",
    "objectives.herald_share",
    "objectives.void_grub_share",
]


def _gd_frame(matches: list[Match], team_id: str) -> pl.DataFrame:
    rows = []
    for m, t, _ in team_matches(matches, team_id):
        if not m.gold_timeline:
            continue
        sign = 1 if t.side == "BLUE" else -1
        rows.extend(
            {"match_id": m.match_id, "minute": f.minute, "gd": sign * (f.blue - f.red)}
            for f in m.gold_timeline
        )
    return pl.DataFrame(rows, schema={"match_id": pl.String, "minute": pl.Int64, "gd": pl.Int64})


def gold_diff_curve(gd: pl.DataFrame) -> list[GoldDiffPoint]:
    out = []
    for minute in sorted(set(gd["minute"].to_list())):
        values = gd.filter(pl.col("minute") == minute)["gd"].cast(pl.Float64).to_numpy()
        lo, hi = t_interval(values)
        out.append(
            GoldDiffPoint(
                minute=minute,
                mean=round(float(values.mean()), 2),
                lower=None if lo is None else round(lo, 2),
                upper=None if hi is None else round(hi, 2),
                n=len(values),
            )
        )
    return out


def _events_frame(matches: list[Match], team_id: str) -> tuple[pl.DataFrame, int]:
    rows = []
    games = 0
    for m, t, _ in team_matches(matches, team_id):
        if m.events is None:
            continue
        games += 1
        for e in m.events:
            rows.append(
                {
                    "match_id": m.match_id,
                    "t": e.timestamp_seconds,
                    "type": e.type,
                    "ours": e.side == t.side,
                    "weight": e.count or 1,
                }
            )
    schema = {"match_id": pl.String, "t": pl.Int64, "type": pl.String, "ours": pl.Boolean, "weight": pl.Int64}
    return pl.DataFrame(rows, schema=schema), games


def objective_timings(ev: pl.DataFrame) -> list[ObjectiveTiming]:
    out = []
    for etype in EVENT_TYPES:
        firsts = (
            ev.filter(pl.col("type") == etype)
            .sort(["match_id", "t"])
            .group_by("match_id", maintain_order=True)
            .first()
        )
        if firsts.height == 0:
            out.append(
                ObjectiveTiming(type=etype, median_seconds=None, p25=None, p75=None, n=0, control_rate=None)
            )
            continue
        times = firsts["t"].cast(pl.Float64).to_numpy()
        p25, med, p75 = np.percentile(times, [25, 50, 75])
        out.append(
            ObjectiveTiming(
                type=etype,
                median_seconds=float(med),
                p25=float(p25),
                p75=float(p75),
                n=firsts.height,
                control_rate=round(float(firsts["ours"].cast(pl.Float64).mean()), 6),
            )
        )
    return out


def _event_share(
    d, ev: pl.DataFrame, games: int, window: int, types: tuple[str, ...], lo: int, hi: int | None
):
    if games == 0:
        return make_result(
            d, None, n=0, window=window, source_ids=[], missing_reason="no game has an event timeline"
        )
    cond = pl.col("type").is_in(list(types)) & (pl.col("t") >= lo)
    if hi is not None:
        cond &= pl.col("t") < hi
    sub = ev.filter(cond)
    game_ids = sorted(set(ev["match_id"].to_list())) if ev.height else []
    if sub.height == 0:
        return make_result(
            d,
            None,
            n=games,
            window=window,
            source_ids=game_ids,
            missing_reason="no such objectives in this window",
        )
    ours = int(sub.filter(pl.col("ours"))["weight"].sum())
    total = int(sub["weight"].sum())
    return make_result(
        d, ours / total, n=games, window=window, source_ids=game_ids, detail={"team": ours, "total": total}
    )


def _frame_metric(d, gd: pl.DataFrame, window: int, minute: int, agg: str) -> MetricResult:
    sub = gd.filter(pl.col("minute") == minute)
    if sub.height == 0:
        return make_result(d, None, n=0, window=window, source_ids=[])
    values = sub["gd"].cast(pl.Float64).to_numpy()
    value = float(values.mean()) if agg == "mean" else float((values > 0).mean())
    return make_result(d, value, n=sub.height, window=window, source_ids=ids(sub))


def _mid_swing(gd: pl.DataFrame, window: int) -> MetricResult:
    a = gd.filter(pl.col("minute") == 14).select("match_id", pl.col("gd").alias("gd14"))
    b = gd.filter(pl.col("minute") == 25).select("match_id", pl.col("gd").alias("gd25"))
    j = a.join(b, on="match_id")
    if j.height == 0:
        return make_result(
            MID_SWING, None, n=0, window=window, source_ids=[], missing_reason="no timeline reaches 25:00"
        )
    swing = (j["gd25"] - j["gd14"]).cast(pl.Float64).to_numpy()
    return make_result(MID_SWING, float(swing.mean()), n=j.height, window=window, source_ids=ids(j))


def _late_win(team_df: pl.DataFrame) -> MetricResult:
    sub = team_df.filter(pl.col("duration_s") > MID_END_S)
    if sub.height == 0:
        return make_result(
            LATE_WIN,
            None,
            n=0,
            window=team_df.height,
            source_ids=[],
            missing_reason="no game lasted beyond 25:00",
        )
    return make_result(
        LATE_WIN,
        float(sub["won"].cast(pl.Float64).mean()),
        n=sub.height,
        window=team_df.height,
        source_ids=ids(sub),
    )


def macro_analysis(matches: list[Match], team_id: str, team_df: pl.DataFrame):
    window = team_df.height
    gd = _gd_frame(matches, team_id)
    ev, event_games = _events_frame(matches, team_id)
    phases = [
        Phase(
            phase="early",
            definition=PHASE_DEFINITIONS["early"],
            metrics=[
                _frame_metric(EARLY_GD, gd, window, 14, "mean"),
                _frame_metric(EARLY_LEAD, gd, window, 14, "lead"),
                _event_share(EARLY_OBJ, ev, event_games, window, EARLY_OBJECTIVES, 0, EARLY_END_S),
            ],
        ),
        Phase(
            phase="mid",
            definition=PHASE_DEFINITIONS["mid"],
            metrics=[
                _mid_swing(gd, window),
                _event_share(MID_OBJ, ev, event_games, window, MID_OBJECTIVES, EARLY_END_S, MID_END_S),
            ],
        ),
        Phase(
            phase="late",
            definition=PHASE_DEFINITIONS["late"],
            metrics=[
                _late_win(team_df),
                _event_share(LATE_OBJ, ev, event_games, window, LATE_OBJECTIVES, MID_END_S, None),
            ],
        ),
    ]
    summary = [m for m in team_metrics(team_df) if m.metric_id in MACRO_SUMMARY]
    return gold_diff_curve(gd), objective_timings(ev), phases, summary
