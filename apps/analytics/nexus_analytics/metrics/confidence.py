"""Deterministic confidence rules (contract §3, ARCHITECTURE §5).

high   = n >= 10 and coverage >= 0.9
medium = n >= 5  and coverage >= 0.6
low    = otherwise, when no value could be computed, or when the metric is flagged experimental.
"""

from __future__ import annotations

from ..models import Confidence, Reliability

HIGH_MIN_N = 10
HIGH_MIN_COVERAGE = 0.9
MEDIUM_MIN_N = 5
MEDIUM_MIN_COVERAGE = 0.6


def confidence_for(
    n: int, coverage: float, *, has_value: bool = True, reliability: Reliability = "stable"
) -> Confidence:
    if not has_value or reliability == "experimental":
        return "low"
    if n >= HIGH_MIN_N and coverage >= HIGH_MIN_COVERAGE:
        return "high"
    if n >= MEDIUM_MIN_N and coverage >= MEDIUM_MIN_COVERAGE:
        return "medium"
    return "low"
