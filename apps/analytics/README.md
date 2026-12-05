# Nexus IQ analytics service

Stateless FastAPI service computing deterministic esports metrics. Contract: `docs/architecture/ANALYTICS_CONTRACT.md`.
It has no database access; the API sends tenant-scoped match data and receives metric results, each with
sample size, coverage, a rule-based confidence and the source match IDs.

## Run

```bash
cd apps/analytics
uv sync                                   # Python 3.13, locked dependencies
uv run uvicorn nexus_analytics.main:app --port 8000
# GET  /health   GET /v1/metrics/catalog   POST /v1/normalize   POST /v1/scouting/team   POST /v1/macro/team   POST /v1/compare
# OpenAPI: http://localhost:8000/docs
```

Env: `LOG_LEVEL` (default INFO, JSON logs to stdout), `ANALYTICS_MAX_BODY_BYTES` (default 25 MiB; larger requests → 413).

## Test and lint

```bash
uv run pytest -q
uv run ruff check . && uv run ruff format --check .
```

## Demo data (synthetic — not real matches)

```bash
uv run python -m nexus_analytics.demo.generator --out fixtures/demo/demo-dataset.json --seed 2026 \
  --csv-out fixtures/demo/demo-rows.csv --csv-games 10
```

Eight fictional teams and players, two fictional splits, BO3 round robins plus BO5 finals under hard Fearless Draft,
standard 20-step pro draft order, per-minute gold timelines and event timelines consistent with team and player stats.
~4% of games deliberately omit the gold timeline and events to exercise missing-data paths. The dataset is marked
`"demo": true` and named "Nexus IQ demo dataset — synthetic, not real matches". Same seed → byte-identical output
(a test asserts the committed fixture matches the generator).

## Layout

| Path | Purpose |
|---|---|
| `nexus_analytics/models.py` | Pydantic contract models (camelCase on the wire) |
| `nexus_analytics/normalize/` | JSON + CSV import → canonical matches + data-quality issues |
| `nexus_analytics/metrics/` | Metric registry, confidence rules, team / player / draft / macro / compare metrics |
| `nexus_analytics/reports.py` | Assembles contract responses |
| `nexus_analytics/demo/` | Fictional roster and deterministic generator |

## CSV extension

A CSV file may start with `# dataset: {"name": "...", "demo": true}` to label its origin; without it the dataset is
named "CSV import" and is not demo data.
