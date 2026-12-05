"""Catalog of every metric the service computes. Each MetricResult carries its definition's id+version."""

from __future__ import annotations

from ..models import MetricDefinition, Reliability, Unit

DEFINITIONS: dict[str, MetricDefinition] = {}


def define(
    metric_id: str,
    label: str,
    *,
    definition: str,
    inputs: list[str],
    method: str,
    unit: Unit,
    missing_data: str,
    version: int = 1,
    reliability: Reliability = "stable",
) -> MetricDefinition:
    if metric_id in DEFINITIONS:
        raise ValueError(f"duplicate metric id {metric_id}")
    d = MetricDefinition(
        metric_id=metric_id,
        version=version,
        label=label,
        definition=definition,
        inputs=inputs,
        method=method,
        unit=unit,
        missing_data=missing_data,
        reliability=reliability,
    )
    DEFINITIONS[metric_id] = d
    return d


def catalog() -> list[MetricDefinition]:
    # Importing the metric modules populates DEFINITIONS.
    from . import compare, draft, macro, player, team  # noqa: F401

    return list(DEFINITIONS.values())
