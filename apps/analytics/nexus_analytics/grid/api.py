"""HTTP-facing helpers for the GRID file feeds (used by main.py)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from pydantic import Field

from ..models import CamelModel
from .catalog import GridCatalog, default_data_dir
from .convert import convert_series

MAX_SERIES_PER_REQUEST = 60


class GridEvent(CamelModel):
    event: str
    series: int


class GridStatus(CamelModel):
    available: bool
    reason: str | None = None
    series_count: int = 0
    events: list[GridEvent] = Field(default_factory=list)


class GridDatasetRequest(CamelModel):
    team: str | None = Field(default=None, max_length=80)
    event: str | None = Field(default=None, max_length=120)
    series_ids: list[str] | None = Field(default=None, max_length=MAX_SERIES_PER_REQUEST)
    limit: int = Field(default=20, ge=1, le=MAX_SERIES_PER_REQUEST)


def _catalog(data_dir: Path | None = None) -> GridCatalog | None:
    directory = data_dir or default_data_dir()
    if directory is None:
        return None
    catalog = GridCatalog(directory)
    return catalog if catalog.available() else None


def grid_status(data_dir: Path | None = None) -> GridStatus:
    catalog = _catalog(data_dir)
    if catalog is None:
        return GridStatus(
            available=False,
            reason=(
                "STL_DATA_DIR is not set to a local clone of cloud9esports/stl-hackathon-2026-grid-starter. "
                "The GRID hackathon data is licensed for local use only and is never bundled."
            ),
        )
    return GridStatus(
        available=True,
        series_count=len(catalog.series()),
        events=[GridEvent(event=str(e["event"]), series=int(e["series"])) for e in catalog.events()],
    )


def grid_dataset(body: GridDatasetRequest, data_dir: Path | None = None) -> dict[str, Any]:
    catalog = _catalog(data_dir)
    if catalog is None:
        raise HTTPException(status_code=409, detail="GRID data is not available on this analytics instance.")
    if not (body.team or body.event or body.series_ids):
        raise HTTPException(status_code=422, detail="Give a team, an event or series ids.")
    rows = catalog.find(team=body.team, event=body.event, series_ids=body.series_ids)
    rows = rows[-body.limit :]
    matches: list[dict[str, Any]] = []
    issues: list[dict[str, Any]] = []
    for s in rows:
        m, i = convert_series(catalog.feed_path(s), s)
        matches.extend(m)
        issues.extend(i)
    label = body.team or body.event or f"{len(rows)} series"
    return {
        "schemaVersion": "nexus.match-dataset/v1",
        "dataset": {
            "name": f"GRID official data: {label}",
            "demo": False,
            "source": "GRID (Sky's The Limit 2026 hackathon data, licensed for the hackathon only)",
            "generatedAt": datetime.now(UTC).isoformat(),
        },
        "matches": matches,
        "conversionIssues": issues,
        "seriesIds": [s.series_id for s in rows],
    }
