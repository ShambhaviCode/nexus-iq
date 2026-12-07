"""FastAPI application: stateless, deterministic analytics (see docs/architecture/ANALYTICS_CONTRACT.md)."""

from __future__ import annotations

import logging
import os
import time
import uuid
from importlib.metadata import PackageNotFoundError, version

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .grid.api import GridDatasetRequest, GridStatus, grid_dataset, grid_status
from .logging_config import configure_logging
from .metrics.registry import catalog
from .models import (
    CompareRequest,
    MetricDefinition,
    NormalizeRequest,
    NormalizeResponse,
    TeamComparison,
    TeamMacroReport,
    TeamRequest,
    TeamScoutingReport,
)
from .normalize import normalize
from .reports import TeamNotFoundError, comparison, macro_report, scouting_report

try:
    VERSION = version("nexus-analytics")
except PackageNotFoundError:  # pragma: no cover - running from a source tree without install
    VERSION = "0.0.0"

# A 500-game dataset with full timelines is ~4 MB of JSON; 25 MB leaves room while bounding memory.
MAX_BODY_BYTES = int(os.environ.get("ANALYTICS_MAX_BODY_BYTES", 25 * 1024 * 1024))
REQUEST_ID_HEADER = "x-request-id"

configure_logging(os.environ.get("LOG_LEVEL", "INFO"))
log = logging.getLogger("nexus_analytics")

app = FastAPI(
    title="Nexus IQ Analytics",
    version=VERSION,
    description="Deterministic esports analytics. Every metric carries sample size, coverage and confidence.",
)


def problem(status: int, code: str, title: str, request: Request, **extra: object) -> JSONResponse:
    body = {
        "type": f"https://nexus-iq.dev/problems/{code.lower().replace('_', '-')}",
        "title": title,
        "status": status,
        "code": code,
        "requestId": getattr(request.state, "request_id", None),
        **extra,
    }
    return JSONResponse(body, status_code=status, media_type="application/problem+json")


@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get(REQUEST_ID_HEADER) or str(uuid.uuid4())
    request.state.request_id = rid
    length = request.headers.get("content-length")
    if length is not None and length.isdigit() and int(length) > MAX_BODY_BYTES:
        return problem(413, "PAYLOAD_TOO_LARGE", f"Request body exceeds {MAX_BODY_BYTES} bytes", request)
    start = time.perf_counter()
    response = await call_next(request)
    response.headers[REQUEST_ID_HEADER] = rid
    if request.url.path != "/health":
        log.info(
            "request completed",
            extra={
                "fields": {
                    "requestId": rid,
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "durationMs": round((time.perf_counter() - start) * 1000, 1),
                }
            },
        )
    return response


@app.exception_handler(RequestValidationError)
async def validation_failed(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [
        {"path": ".".join(str(p) for p in e["loc"] if p != "body") or "(root)", "message": e["msg"]}
        for e in exc.errors()
    ]
    return problem(422, "VALIDATION_FAILED", "Request validation failed", request, errors=errors[:200])


@app.exception_handler(TeamNotFoundError)
async def team_not_found(request: Request, exc: TeamNotFoundError) -> JSONResponse:
    return problem(404, "TEAM_NOT_IN_MATCHES", str(exc), request)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": VERSION}


@app.get("/v1/metrics/catalog", response_model=list[MetricDefinition], response_model_by_alias=True)
def metrics_catalog() -> list[MetricDefinition]:
    return catalog()


@app.post("/v1/normalize", response_model=NormalizeResponse, response_model_by_alias=True)
def normalize_endpoint(body: NormalizeRequest) -> NormalizeResponse:
    return normalize(body.format, body.content)


@app.post("/v1/scouting/team", response_model=TeamScoutingReport, response_model_by_alias=True)
def scouting_endpoint(body: TeamRequest) -> TeamScoutingReport:
    return scouting_report(body.matches, body.team_id)


@app.post("/v1/macro/team", response_model=TeamMacroReport, response_model_by_alias=True)
def macro_endpoint(body: TeamRequest) -> TeamMacroReport:
    return macro_report(body.matches, body.team_id)


@app.post("/v1/compare", response_model=TeamComparison, response_model_by_alias=True)
def compare_endpoint(body: CompareRequest) -> TeamComparison:
    return comparison(body.matches, body.team_ids)


@app.get("/v1/grid/status", response_model=GridStatus, response_model_by_alias=True)
def grid_status_endpoint() -> GridStatus:
    return grid_status()


@app.post("/v1/grid/dataset")
def grid_dataset_endpoint(body: GridDatasetRequest) -> dict[str, object]:
    return grid_dataset(body)
