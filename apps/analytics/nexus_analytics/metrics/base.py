"""Building blocks shared by metric modules: result construction and generic aggregations."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
import polars as pl
from scipy import stats as sps

from ..models import MetricDefinition, MetricResult
from .confidence import confidence_for


def make_result(
    d: MetricDefinition,
    value: float | None,
    *,
    n: int,
    window: int,
    source_ids: Sequence[str],
    missing_reason: str | None = None,
    detail: dict[str, Any] | None = None,
) -> MetricResult:
    """n = games that had the required inputs; window = games considered. coverage = n / window."""
    coverage = (n / window) if window > 0 else 0.0
    if value is not None and not np.isfinite(value):
        value = None
    if value is None and missing_reason is None:
        missing_reason = "no game in the window has the required inputs"
    return MetricResult(
        metric_id=d.metric_id,
        version=d.version,
        label=d.label,
        value=None if value is None else round(float(value), 6),
        unit=d.unit,
        sample_size=n,
        coverage=round(coverage, 6),
        confidence=confidence_for(n, coverage, has_value=value is not None, reliability=d.reliability),
        source_match_ids=list(source_ids),
        missing_reason=None if value is not None else missing_reason,
        detail=detail,
    )


def ids(df: pl.DataFrame) -> list[str]:
    return df["match_id"].to_list() if df.height else []


def rate(d: MetricDefinition, df: pl.DataFrame, col: str, *, missing: str | None = None) -> MetricResult:
    """Share of games where boolean `col` is true, over games where it is known."""
    sub = df.filter(pl.col(col).is_not_null())
    if sub.height == 0:
        return make_result(d, None, n=0, window=df.height, source_ids=[], missing_reason=missing)
    hits = int(sub[col].sum())
    lo, hi = wilson_interval(hits, sub.height)
    return make_result(
        d,
        hits / sub.height,
        n=sub.height,
        window=df.height,
        source_ids=ids(sub),
        detail={"successes": hits, "wilsonLower": lo, "wilsonUpper": hi},
    )


def share(d: MetricDefinition, df: pl.DataFrame, col: str, opp_col: str, noun: str) -> MetricResult:
    """sum(team) / sum(team + opponent) over games where both counts are known."""
    sub = df.filter(pl.col(col).is_not_null() & pl.col(opp_col).is_not_null())
    if sub.height == 0:
        return make_result(d, None, n=0, window=df.height, source_ids=[])
    own, opp = int(sub[col].sum()), int(sub[opp_col].sum())
    if own + opp == 0:
        return make_result(
            d,
            None,
            n=sub.height,
            window=df.height,
            source_ids=ids(sub),
            missing_reason=f"no {noun} were taken by either team in {sub.height} game(s)",
            detail={"team": 0, "opponent": 0},
        )
    return make_result(
        d,
        own / (own + opp),
        n=sub.height,
        window=df.height,
        source_ids=ids(sub),
        detail={"team": own, "opponent": opp},
    )


def mean_of(d: MetricDefinition, df: pl.DataFrame, col: str, *, missing: str | None = None) -> MetricResult:
    sub = df.filter(pl.col(col).is_not_null())
    if sub.height == 0:
        return make_result(d, None, n=0, window=df.height, source_ids=[], missing_reason=missing)
    values = sub[col].cast(pl.Float64).to_numpy()
    detail = {
        "median": float(np.median(values)),
        "stdev": float(np.std(values, ddof=1)) if len(values) > 1 else None,
        "min": float(values.min()),
        "max": float(values.max()),
    }
    return make_result(
        d, float(values.mean()), n=sub.height, window=df.height, source_ids=ids(sub), detail=detail
    )


def wilson_interval(
    successes: int, n: int, z: float = 1.959963984540054
) -> tuple[float | None, float | None]:
    """95% Wilson score interval for a binomial proportion."""
    if n == 0:
        return None, None
    p = successes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return round(float(centre - half), 6), round(float(centre + half), 6)


def t_interval(values: np.ndarray, level: float = 0.95) -> tuple[float | None, float | None]:
    """Two-sided Student-t confidence interval for the mean; None when n < 2."""
    n = len(values)
    if n < 2:
        return None, None
    mean = float(values.mean())
    sem = float(np.std(values, ddof=1)) / np.sqrt(n)
    if sem == 0:
        return mean, mean
    half = float(sps.t.ppf((1 + level) / 2, df=n - 1)) * sem
    return mean - half, mean + half
