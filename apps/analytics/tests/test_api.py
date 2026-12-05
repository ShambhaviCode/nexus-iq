import json

import pytest
from fastapi.testclient import TestClient

from nexus_analytics.main import app

from .conftest import doc, make_match


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_catalog_is_camel_case(client):
    body = client.get("/v1/metrics/catalog").json()
    assert len(body) >= 40
    first = body[0]
    assert {
        "metricId",
        "version",
        "label",
        "definition",
        "inputs",
        "method",
        "unit",
        "missingData",
        "reliability",
    } <= set(first)
    assert len({d["metricId"] for d in body}) == len(body)


def test_normalize_endpoint(client):
    r = client.post("/v1/normalize", json={"format": "json", "content": doc(make_match("a"), demo=True)})
    assert r.status_code == 200
    body = r.json()
    assert body["summary"]["accepted"] == 1
    assert body["matches"][0]["externalId"] == "a"
    assert body["matches"][0]["teams"][0]["players"][0]["damageToChampions"] == 10000
    assert r.headers["x-request-id"]


def test_scouting_macro_compare(client, demo_text):
    matches = json.loads(demo_text)["matches"]
    team = matches[0]["teams"][0]["name"]
    other = matches[0]["teams"][1]["name"]
    r = client.post("/v1/scouting/team", json={"teamId": team, "matches": matches})
    assert r.status_code == 200
    body = r.json()
    assert body["teamName"] == team
    assert set(body["window"]) == {"games", "from", "to", "patches"}
    wr = next(m for m in body["metrics"] if m["metricId"] == "results.win_rate")
    assert {"sampleSize", "coverage", "confidence", "sourceMatchIds", "missingReason"} <= set(wr)
    assert len(body["players"]) == 5
    assert body["draft"]["firstPickPriority"]

    macro = client.post("/v1/macro/team", json={"teamId": team, "matches": matches}).json()
    assert [p["phase"] for p in macro["phases"]] == ["early", "mid", "late"]
    assert macro["goldDiffCurve"][0]["minute"] == 0

    cmp_ = client.post("/v1/compare", json={"teamIds": [team, other], "matches": matches}).json()
    assert cmp_["headToHead"]["games"] >= 1
    assert cmp_["headToHead"]["winsA"] + cmp_["headToHead"]["winsB"] == cmp_["headToHead"]["games"]


def test_validation_errors_are_problem_json(client):
    r = client.post("/v1/scouting/team", json={"teamId": "x", "matches": [{"externalId": "a"}]})
    assert r.status_code == 422
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["code"] == "VALIDATION_FAILED"
    assert any(e["path"].startswith("matches.0") for e in body["errors"])


def test_unknown_team_is_404(client):
    r = client.post("/v1/scouting/team", json={"teamId": "Nobody", "matches": [make_match("a")]})
    assert r.status_code == 404
    assert r.json()["code"] == "TEAM_NOT_IN_MATCHES"


def test_oversized_body_is_413(client):
    r = client.post(
        "/v1/normalize",
        content=b"{}",
        headers={"content-type": "application/json", "content-length": str(100 * 1024 * 1024)},
    )
    assert r.status_code == 413
    assert r.json()["code"] == "PAYLOAD_TOO_LARGE"
