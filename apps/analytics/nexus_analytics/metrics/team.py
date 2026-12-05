"""Team-level results, objective control, economy and tempo metrics."""

from __future__ import annotations

import polars as pl
from pydantic.alias_generators import to_camel

from ..models import MetricResult
from .base import ids, make_result, mean_of, rate, share, wilson_interval
from .confidence import confidence_for
from .registry import define

_WINDOW = "Games in the requested window in which the team played."

WIN_RATE = define(
    "results.win_rate",
    "Win rate",
    definition="Share of games won.",
    inputs=["teams[].won"],
    method="wins / games. detail carries the 95% Wilson score interval.",
    unit="ratio",
    missing_data="Every canonical match has a result, so n always equals the window.",
)
WIN_RATE_BLUE = define(
    "results.win_rate_blue",
    "Win rate on blue side",
    definition="Share of blue-side games won.",
    inputs=["teams[].side", "teams[].won"],
    method="blue wins / blue games (Wilson interval in detail).",
    unit="ratio",
    missing_data="Null when the team played no blue-side game in the window.",
)
WIN_RATE_RED = define(
    "results.win_rate_red",
    "Win rate on red side",
    definition="Share of red-side games won.",
    inputs=["teams[].side", "teams[].won"],
    method="red wins / red games (Wilson interval in detail).",
    unit="ratio",
    missing_data="Null when the team played no red-side game in the window.",
)

_FIRSTS = {
    "first_blood": ("objectives.first_blood_rate", "First blood rate", "the first champion kill"),
    "first_tower": ("objectives.first_tower_rate", "First tower rate", "the first tower"),
    "first_dragon": ("objectives.first_dragon_rate", "First dragon rate", "the first dragon"),
    "first_herald": ("objectives.first_herald_rate", "First herald rate", "the first Rift Herald"),
    "first_baron": ("objectives.first_baron_rate", "First baron rate", "the first Baron Nashor"),
}
FIRST_DEFS = {
    col: define(
        mid,
        label,
        definition=f"Share of games in which the team secured {noun}.",
        inputs=[f"teams[].stats.{to_camel(col)}"],
        method=f"games with stats.{col}=true / games where stats.{col} is known (Wilson interval in detail).",
        unit="ratio",
        missing_data=f"Games where stats.{col} is null are excluded from n; "
        "coverage reports the excluded share.",
    )
    for col, (mid, label, noun) in _FIRSTS.items()
}

_SHARES = {
    "dragons": ("objectives.dragon_share", "Dragon control", "dragons"),
    "barons": ("objectives.baron_share", "Baron control", "barons"),
    "heralds": ("objectives.herald_share", "Herald control", "heralds"),
    "void_grubs": ("objectives.void_grub_share", "Void grub control", "void grubs"),
    "towers": ("objectives.tower_share", "Tower share", "towers"),
}
SHARE_DEFS = {
    col: define(
        mid,
        label,
        definition=f"Share of all {noun} taken in the team's games that the team took.",
        inputs=[f"teams[].stats.{col}"],
        method=f"sum(team {noun}) / sum(team + opponent {noun}) over games where both counts are known.",
        unit="ratio",
        missing_data="Games with either count null are excluded. "
        "Null with an explanation if none were taken at all.",
    )
    for col, (mid, label, noun) in _SHARES.items()
}

GD_DEFS = {
    minute: define(
        f"economy.gold_diff_at_{minute}",
        f"Gold difference at {minute}:00",
        definition=f"Mean team gold minus opponent gold at minute {minute}.",
        inputs=[f"teams[].stats.goldAt{minute}", "goldTimeline"],
        method=f"mean over games of (team goldAt{minute} - opponent goldAt{minute}); "
        "when the stat is absent the "
        f"gold timeline frame for minute {minute} is used. detail: median, stdev, min, max.",
        unit="gold",
        missing_data=f"Games with neither goldAt{minute} for both teams "
        f"nor a timeline frame at minute {minute} "
        "are excluded.",
    )
    for minute in (10, 15, 20)
}

COMEBACK = define(
    "economy.comeback_rate",
    "Comeback rate",
    definition="Share of games won after trailing in gold at 15:00.",
    inputs=["gold difference at 15:00", "teams[].won"],
    method="wins / games where gold diff at 15 < 0. n is the number of such games; coverage is the share of "
    "window games with a known gold diff at 15.",
    unit="ratio",
    missing_data="Null when the team never trailed at 15:00 among games with gold data.",
)
THROW = define(
    "economy.throw_rate",
    "Throw rate",
    definition="Share of games lost after leading by at least 1,000 gold at 15:00.",
    inputs=["gold difference at 15:00", "teams[].won"],
    method="losses / games where gold diff at 15 >= 1000. n is the number of such games.",
    unit="ratio",
    missing_data="Null when the team never led by 1,000+ at 15:00 among games with gold data.",
)
DURATION_WINS = define(
    "tempo.avg_duration_wins",
    "Average win duration",
    definition="Mean game length of the team's wins.",
    inputs=["durationSeconds", "teams[].won"],
    method="mean(durationSeconds) over won games.",
    unit="seconds",
    missing_data="Null when the team has no wins in the window.",
)
DURATION_LOSSES = define(
    "tempo.avg_duration_losses",
    "Average loss duration",
    definition="Mean game length of the team's losses.",
    inputs=["durationSeconds", "teams[].won"],
    method="mean(durationSeconds) over lost games.",
    unit="seconds",
    missing_data="Null when the team has no losses in the window.",
)
KPM = define(
    "tempo.kills_per_minute",
    "Kills per minute",
    definition="Team champion kills per minute of game time.",
    inputs=["teams[].stats.kills", "teams[].players[].kills", "durationSeconds"],
    method="sum(team kills) / sum(game minutes). "
    "Team kills = stats.kills, or the sum of the five players' kills.",
    unit="per_minute",
    missing_data="Player kills are required by the contract, so every game contributes.",
)
COMBINED_KPM = define(
    "tempo.combined_kills_per_minute",
    "Combined kills per minute",
    definition="Kills by both teams per minute in the team's games (game bloodiness).",
    inputs=["teams[].players[].kills", "durationSeconds"],
    method="sum(team + opponent kills) / sum(game minutes).",
    unit="per_minute",
    missing_data="Every game contributes.",
)

CORE_TEAM_METRICS = [
    "results.win_rate",
    "economy.gold_diff_at_15",
    "objectives.first_dragon_rate",
    "objectives.dragon_share",
    "objectives.baron_share",
    "economy.comeback_rate",
    "tempo.avg_duration_wins",
]


def _win_rate(d, df: pl.DataFrame, window: int) -> MetricResult:
    if df.height == 0:
        return make_result(d, None, n=0, window=window, source_ids=[], missing_reason="no games on this side")
    wins = int(df["won"].sum())
    lo, hi = wilson_interval(wins, df.height)
    return make_result(
        d,
        wins / df.height,
        n=df.height,
        window=window,
        source_ids=ids(df),
        detail={"wins": wins, "losses": df.height - wins, "wilsonLower": lo, "wilsonUpper": hi},
    )


def _side_win_rate(d, side_df: pl.DataFrame) -> MetricResult:
    return _win_rate(d, side_df, side_df.height)


def _conditional(d, df: pl.DataFrame, condition: pl.Expr, success: pl.Expr, missing: str) -> MetricResult:
    known = df.filter(pl.col("gd15").is_not_null())
    qualifying = known.filter(condition)
    if qualifying.height == 0:
        return make_result(d, None, n=0, window=df.height, source_ids=[], missing_reason=missing)
    hits = qualifying.filter(success).height
    lo, hi = wilson_interval(hits, qualifying.height)
    # coverage reflects data availability (games with gold@15), n the qualifying sample.
    res = make_result(
        d,
        hits / qualifying.height,
        n=qualifying.height,
        window=df.height,
        source_ids=ids(qualifying),
        detail={"successes": hits, "gamesWithGoldAt15": known.height, "wilsonLower": lo, "wilsonUpper": hi},
    )
    res.coverage = round(known.height / df.height, 6) if df.height else 0.0
    res.confidence = confidence_for(res.sample_size, res.coverage, has_value=True, reliability=d.reliability)
    return res


def _duration(d, df: pl.DataFrame, won: bool) -> MetricResult:
    sub = df.filter(pl.col("won") == won)
    if sub.height == 0:
        return make_result(
            d,
            None,
            n=0,
            window=df.height,
            source_ids=[],
            missing_reason=f"no {'wins' if won else 'losses'} in window",
        )
    values = sub["duration_s"].to_numpy()
    # Population = wins (or losses); every game has a duration, so coverage is complete.
    return make_result(
        d,
        float(values.mean()),
        n=sub.height,
        window=sub.height,
        source_ids=ids(sub),
        detail={"medianSeconds": float(pl.Series(values).median() or 0)},
    )


def _per_minute(d, df: pl.DataFrame, cols: list[str]) -> MetricResult:
    if df.height == 0:
        return make_result(d, None, n=0, window=0, source_ids=[])
    total = sum(int(df[c].sum()) for c in cols)
    minutes = float(df["minutes"].sum())
    return make_result(
        d, total / minutes, n=df.height, window=df.height, source_ids=ids(df), detail={"kills": total}
    )


def team_metrics(df: pl.DataFrame) -> list[MetricResult]:
    """All team-level metrics over a team-game frame (see frames.team_game_frame)."""
    w = df.height
    out = [
        _win_rate(WIN_RATE, df, w),
        # Side splits: the population is the side's games, all of which have side + result, so
        # coverage is complete and confidence depends on the side's own sample size.
        _side_win_rate(WIN_RATE_BLUE, df.filter(pl.col("side") == "BLUE")),
        _side_win_rate(WIN_RATE_RED, df.filter(pl.col("side") == "RED")),
    ]
    out += [rate(d, df, col) for col, d in FIRST_DEFS.items()]
    out += [share(d, df, col, f"opp_{col}", _SHARES[col][2]) for col, d in SHARE_DEFS.items()]
    out += [mean_of(d, df, f"gd{minute}") for minute, d in GD_DEFS.items()]
    out.append(
        _conditional(
            COMEBACK,
            df,
            pl.col("gd15") < 0,
            pl.col("won"),
            "the team never trailed at 15:00 in games with gold data",
        )
    )
    out.append(
        _conditional(
            THROW,
            df,
            pl.col("gd15") >= 1000,
            ~pl.col("won"),
            "the team never led by 1,000+ gold at 15:00 in games with gold data",
        )
    )
    out.append(_duration(DURATION_WINS, df, True))
    out.append(_duration(DURATION_LOSSES, df, False))
    out.append(_per_minute(KPM, df, ["kills"]))
    out.append(_per_minute(COMBINED_KPM, df, ["kills", "opp_kills"]))
    return out
