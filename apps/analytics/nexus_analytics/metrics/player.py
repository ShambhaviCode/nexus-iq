"""Player performance metrics (per player, over the games they played for the team)."""

from __future__ import annotations

from collections import Counter

import polars as pl

from ..models import ROLES, ChampionPoolEntry, MetricResult, PlayerSummary
from .base import ids, make_result
from .registry import define

KDA = define(
    "player.kda",
    "KDA",
    definition="(kills + assists) / deaths, aggregated over the window.",
    inputs=["players[].kills", "players[].deaths", "players[].assists"],
    method="(sum kills + sum assists) / max(1, sum deaths). Aggregate ratio, not a mean of per-game ratios.",
    unit="number",
    missing_data="K/D/A are required by the contract; every game contributes.",
)
CS_PER_MIN = define(
    "player.cs_per_min",
    "CS per minute",
    definition="Creep score per minute of game time.",
    inputs=["players[].cs", "durationSeconds"],
    method="sum(cs) / sum(game minutes) over games where cs is known.",
    unit="per_minute",
    missing_data="Games where the player's cs is null are excluded.",
)
GOLD_SHARE = define(
    "player.gold_share",
    "Gold share",
    definition="Player gold as a share of the team's total gold.",
    inputs=["players[].gold"],
    method="sum(player gold) / sum(team gold) where team gold is the sum of all five players' gold.",
    unit="ratio",
    missing_data="Games where any teammate's gold is null are excluded.",
)
DAMAGE_SHARE = define(
    "player.damage_share",
    "Damage share",
    definition="Player damage to champions as a share of the team's.",
    inputs=["players[].damageToChampions"],
    method="sum(player damage) / sum(team damage) where team damage is the sum over all five players.",
    unit="ratio",
    missing_data="Games where any teammate's damage is null are excluded.",
)
KILL_PARTICIPATION = define(
    "player.kill_participation",
    "Kill participation",
    definition="Share of team kills the player killed or assisted.",
    inputs=["players[].kills", "players[].assists", "team kills"],
    method="sum(kills + assists) / sum(team kills) over games where the team scored at least one kill.",
    unit="ratio",
    missing_data="Games where the team scored zero kills are excluded (undefined participation).",
)
VISION_PER_MIN = define(
    "player.vision_per_min",
    "Vision score per minute",
    definition="Vision score per minute of game time.",
    inputs=["players[].visionScore", "durationSeconds"],
    method="sum(vision score) / sum(game minutes) over games where vision score is known.",
    unit="per_minute",
    missing_data="Games where vision score is null are excluded.",
)
CS_DIFF_10 = define(
    "player.cs_diff_at_10",
    "CS difference at 10:00",
    definition="Mean CS lead over the opposing player in the same role at 10:00.",
    inputs=["players[].csAt10 (both lane opponents)"],
    method="mean(player csAt10 - lane opponent csAt10) over games where both are known.",
    unit="count",
    missing_data="Games where either csAt10 is null are excluded.",
)


def _ratio(
    d, df: pl.DataFrame, num: pl.Expr, den: pl.Expr, mask: pl.Expr | None, window: int
) -> MetricResult:
    sub = df.filter(mask) if mask is not None else df
    if sub.height == 0:
        return make_result(d, None, n=0, window=window, source_ids=[])
    n_val = float(sub.select(num.sum()).item())
    d_val = float(sub.select(den.sum()).item())
    if d_val == 0:
        return make_result(
            d, None, n=sub.height, window=window, source_ids=ids(sub), missing_reason="denominator is zero"
        )
    return make_result(d, n_val / d_val, n=sub.height, window=window, source_ids=ids(sub))


def player_metrics(df: pl.DataFrame) -> list[MetricResult]:
    """Metrics for one player's game frame (rows from frames.player_game_frame)."""
    w = df.height
    c = pl.col
    if w == 0:
        return []
    kda_den = max(1, int(df["deaths"].sum()))
    kda = make_result(
        KDA,
        (int(df["kills"].sum()) + int(df["assists"].sum())) / kda_den,
        n=w,
        window=w,
        source_ids=ids(df),
        detail={
            "kills": int(df["kills"].sum()),
            "deaths": int(df["deaths"].sum()),
            "assists": int(df["assists"].sum()),
        },
    )
    diff = df.filter(c("cs_at10").is_not_null() & c("opp_cs_at10").is_not_null())
    if diff.height:
        values = (diff["cs_at10"] - diff["opp_cs_at10"]).cast(pl.Float64)
        cs10 = make_result(CS_DIFF_10, float(values.mean()), n=diff.height, window=w, source_ids=ids(diff))
    else:
        cs10 = make_result(CS_DIFF_10, None, n=0, window=w, source_ids=[])
    return [
        kda,
        _ratio(CS_PER_MIN, df, c("cs"), c("minutes"), c("cs").is_not_null(), w),
        _ratio(
            GOLD_SHARE,
            df,
            c("gold"),
            c("team_gold"),
            c("gold").is_not_null() & c("team_gold").is_not_null(),
            w,
        ),
        _ratio(
            DAMAGE_SHARE,
            df,
            c("damage"),
            c("team_damage"),
            c("damage").is_not_null() & c("team_damage").is_not_null(),
            w,
        ),
        _ratio(KILL_PARTICIPATION, df, c("kills") + c("assists"), c("team_kills"), c("team_kills") > 0, w),
        _ratio(VISION_PER_MIN, df, c("vision"), c("minutes"), c("vision").is_not_null(), w),
        cs10,
    ]


def player_summaries(pf: pl.DataFrame) -> list[PlayerSummary]:
    out: list[PlayerSummary] = []
    if pf.height == 0:
        return out
    for key in sorted(set(pf["player_key"].to_list())):
        df = pf.filter(pl.col("player_key") == key)
        roles = Counter(df["role"].to_list())
        role = sorted(roles.items(), key=lambda kv: (-kv[1], ROLES.index(kv[0])))[0][0]
        pool = (
            df.group_by("champion")
            .agg(pl.len().alias("games"), pl.col("won").sum().alias("wins"))
            .sort(["games", "wins", "champion"], descending=[True, True, False])
        )
        out.append(
            PlayerSummary(
                player_id=df["player_id"][0],
                handle=df["handle"][-1],
                role=role,
                games=df.height,
                metrics=player_metrics(df),
                champion_pool=[ChampionPoolEntry(**r) for r in pool.to_dicts()],
            )
        )
    out.sort(key=lambda p: (ROLES.index(p.role), -p.games, p.handle))
    return out
