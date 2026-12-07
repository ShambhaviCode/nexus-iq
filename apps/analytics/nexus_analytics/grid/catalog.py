"""Index of League of Legends series in the hackathon data repository (lol/series.csv)."""

from __future__ import annotations

import csv
import os
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class GridSeries:
    series_id: str
    event: str
    stage: str
    scheduled_start: str
    teams: str
    file: str

    @property
    def league(self) -> str:
        return self.event.split(" - ", 1)[0].strip()

    @property
    def season(self) -> str:
        return self.scheduled_start[:4]


def default_data_dir() -> Path | None:
    raw = os.environ.get("STL_DATA_DIR")
    return Path(raw).expanduser() if raw else None


class GridCatalog:
    """Reads only the series index; feeds are opened lazily by the converter."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self._series: list[GridSeries] | None = None

    @property
    def index_path(self) -> Path:
        return self.data_dir / "lol" / "series.csv"

    def available(self) -> bool:
        return self.index_path.is_file()

    def series(self) -> list[GridSeries]:
        if self._series is None:
            with self.index_path.open(newline="", encoding="utf-8") as f:
                self._series = [
                    GridSeries(
                        series_id=r["series_id"],
                        event=r["event"],
                        stage=r["stage"],
                        scheduled_start=r["scheduled_start"],
                        teams=r["teams"],
                        file=r["file"],
                    )
                    for r in csv.DictReader(f)
                ]
        return self._series

    def find(
        self, *, team: str | None = None, event: str | None = None, series_ids: list[str] | None = None
    ) -> list[GridSeries]:
        rows = self.series()
        if series_ids:
            wanted = set(series_ids)
            rows = [r for r in rows if r.series_id in wanted]
        if team:
            # Whole-word match against each side's name, so "T1" does not match every team containing "t1".
            pattern = re.compile(rf"(?<![\w.]){re.escape(team.strip())}(?![\w.])", re.IGNORECASE)
            rows = [r for r in rows if any(pattern.search(side) for side in r.teams.split(" vs "))]
        if event:
            e = event.casefold()
            rows = [r for r in rows if e in r.event.casefold()]
        return sorted(rows, key=lambda r: r.scheduled_start)

    def feed_path(self, s: GridSeries) -> Path:
        path = (self.data_dir / s.file).resolve()
        if self.data_dir.resolve() not in path.parents:
            raise ValueError(f"series file escapes the data directory: {s.file}")
        return path

    def events(self) -> list[dict[str, int | str]]:
        counts: dict[str, int] = {}
        for r in self.series():
            counts[r.event] = counts.get(r.event, 0) + 1
        return [{"event": k, "series": v} for k, v in sorted(counts.items())]
