"""Official GRID data (Sky's The Limit 2026 hackathon file feeds) -> nexus.match-dataset/v1.

The data is licensed for the hackathon only and is read from a local clone of
cloud9esports/stl-hackathon-2026-grid-starter (STL_DATA_DIR). Nothing from it is ever written into this
repository; converted datasets are returned in memory.
"""

from .catalog import GridCatalog, GridSeries
from .convert import convert_series

__all__ = ["GridCatalog", "GridSeries", "convert_series"]
