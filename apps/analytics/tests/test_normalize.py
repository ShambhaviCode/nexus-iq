import copy
import json

import pytest

from nexus_analytics.normalize import normalize
from nexus_analytics.normalize.csv_import import to_csv

from .conftest import doc, make_match, parse, standard_draft


def codes(resp, severity=None):
    return [i.code for i in resp.issues if severity is None or i.severity == severity]


def run(*matches, demo=False):
    return normalize("json", doc(*matches, demo=demo))


def test_valid_match_is_accepted_with_coverage_infos():
    r = run(make_match("ok"), demo=True)
    assert r.summary.accepted == 1
    assert r.summary.errors == 0
    assert r.summary.demo is True
    assert set(codes(r, "info")) == {"missing_draft", "missing_gold_timeline", "missing_events"}
    assert r.matches[0].external_id == "ok"


@pytest.mark.parametrize(
    ("mutate", "code"),
    [
        (lambda m: m["teams"].pop(), "invalid_team_count"),
        (lambda m: m["teams"][1].update(side="BLUE"), "invalid_sides"),
        (lambda m: m["teams"][1].update(won=True), "invalid_result"),
        (lambda m: m["teams"][1].update(name="Alpha"), "same_team_both_sides"),
        (lambda m: m["teams"][0]["players"].pop(), "invalid_roster_size"),
        (lambda m: m["teams"][0]["players"][1].update(role="TOP"), "duplicate_role"),
        (lambda m: m["teams"][1]["players"][0].update(champion="Aatrox"), "duplicate_champion"),
        (
            lambda m: (
                m["teams"][0]["stats"].update(firstBlood=True),
                m["teams"][1]["stats"].update(firstBlood=True),
            ),
            "conflicting_first_objective",
        ),
        (
            lambda m: m.update(events=[{"timestampSeconds": 5000, "type": "KILL", "side": "BLUE"}]),
            "event_after_game_end",
        ),
        (
            lambda m: m.update(
                goldTimeline=[{"minute": 0, "blue": 1, "red": 1}, {"minute": 0, "blue": 2, "red": 2}]
            ),
            "gold_timeline_not_monotonic",
        ),
        (
            lambda m: m.update(
                goldTimeline=[{"minute": 0, "blue": 1, "red": 1}, {"minute": 90, "blue": 2, "red": 2}]
            ),
            "gold_timeline_exceeds_duration",
        ),
        (lambda m: m.update(patch="26"), "schema_violation"),
        (lambda m: m.update(playedAt="2026-05-01T12:00:00"), "schema_violation"),  # naive datetime
        (lambda m: m["teams"][0]["players"][0].update(kills=-1), "schema_violation"),
    ],
)
def test_errors_reject_the_match(mutate, code):
    m = make_match("bad")
    mutate(m)
    r = run(m, make_match("good"))
    assert code in codes(r, "error")
    assert [x.external_id for x in r.matches] == ["good"]
    assert r.summary.rejected == 1
    err = next(i for i in r.issues if i.code == code)
    assert err.match_external_id == "bad"
    assert err.path.startswith("matches[0]")


def test_draft_rules():
    d = standard_draft()
    too_long = make_match(
        "long", draft=[*d, {"sequence": 21, "side": "RED", "action": "BAN", "champion": "X"}]
    )
    assert "schema_violation" in codes(run(too_long), "error")  # sequence > 20 rejected by schema

    gap = copy.deepcopy(d)
    gap[3]["sequence"] = 19
    gap[18]["sequence"] = 19  # duplicate 19, sequence 4 now missing
    assert "draft_sequence_invalid" in codes(run(make_match("gap", draft=gap)), "error")

    dup = copy.deepcopy(d)
    dup[1]["champion"] = dup[0]["champion"]
    assert "draft_duplicate_champion" in codes(run(make_match("dup", draft=dup)), "error")

    mismatch = copy.deepcopy(d)
    next(a for a in mismatch if a["action"] == "PICK" and a["side"] == "BLUE")["champion"] = "Zed"
    assert "draft_roster_mismatch" in codes(run(make_match("mm", draft=mismatch)), "error")

    partial = run(make_match("partial", draft=d[:6]))
    assert "incomplete_draft" in codes(partial, "warning")
    assert partial.summary.accepted == 1

    full = run(make_match("full", draft=d))
    assert codes(full, "error") == []
    assert "nonstandard_draft_order" not in codes(full)


def test_warnings_keep_the_match():
    m = make_match(
        "w",
        duration=600,
        goldTimeline=[{"minute": 0, "blue": 2500, "red": 2500}, {"minute": 5, "blue": 9000, "red": 9000}],
        events=[{"timestampSeconds": 300, "type": "DRAGON", "side": "BLUE"}],
        blue_stats={"dragons": 2},
    )
    r = run(m)
    assert set(codes(r, "warning")) == {"very_short_game", "gold_timeline_gaps", "stats_event_mismatch"}
    assert r.summary.accepted == 1


def test_duplicate_external_id_rejects_later_one():
    r = run(make_match("same"), make_match("same", played_at="2026-06-01T00:00:00Z"))
    assert r.summary.accepted == 1
    assert r.matches[0].played_at.month == 5
    dup = next(i for i in r.issues if i.code == "duplicate_external_id")
    assert dup.path == "matches[1]"


@pytest.mark.parametrize(
    ("content", "code"),
    [
        ("{not json", "invalid_json"),
        ("[]", "invalid_document"),
        (json.dumps({"schemaVersion": "v0", "matches": []}), "unsupported_schema_version"),
        (
            json.dumps({"schemaVersion": "nexus.match-dataset/v1", "dataset": {"name": "x"}, "matches": {}}),
            "invalid_matches",
        ),
    ],
)
def test_document_level_errors(content, code):
    r = normalize("json", content)
    assert code in codes(r, "error")
    assert r.matches == []


def test_missing_dataset_metadata_is_warning_and_not_demo():
    r = normalize(
        "json", json.dumps({"schemaVersion": "nexus.match-dataset/v1", "matches": [make_match("a")]})
    )
    assert "missing_dataset_metadata" in codes(r, "warning")
    assert r.dataset.demo is False
    assert r.summary.accepted == 1


# ------------------------------------------------------------------ CSV


def test_csv_round_trip_preserves_supported_fields():
    raw = make_match(
        "rt",
        series={"externalId": "S1", "format": "BO3", "gameNumber": 2},
        blue_stats={"dragons": 3, "firstBlood": True, "goldAt15": 25000, "towers": 9},
        red_stats={"dragons": 1, "firstBlood": False, "goldAt15": 24000, "towers": 2},
    )
    raw["teams"][0]["bans"] = ["Zed", "Yasuo"]
    original = parse(raw)[0]
    r = normalize("csv", to_csv([original]))
    assert r.summary.errors == 0
    m = r.matches[0]
    assert m.patch == "26.10"  # not coerced to 26.1
    assert m.series.game_number == 2
    assert m.teams[0].stats.first_blood is True
    assert m.teams[0].stats.gold_at15 == 25000
    assert m.teams[0].bans == ["Zed", "Yasuo"]
    assert [p.model_dump() for p in m.teams[1].players] == [p.model_dump() for p in original.teams[1].players]
    assert m.draft is None
    assert "missing_draft" in codes(r, "info")


def test_csv_metadata_line_labels_demo():
    m = parse(make_match("a"))[0]
    from nexus_analytics.models import Dataset

    text = to_csv([m], Dataset(name="Demo CSV", demo=True))
    assert text.startswith("# dataset:")
    r = normalize("csv", text)
    assert r.dataset.demo is True
    assert r.dataset.name == "Demo CSV"


def test_csv_bad_values_and_missing_columns():
    text = to_csv(parse(make_match("a"), make_match("b", played_at="2026-05-02T00:00:00Z")))
    lines = text.splitlines()
    header = lines[0].split(",")
    kills_i = header.index("kills")
    row = lines[2].split(",")  # first player row of game a
    row[kills_i] = "many"
    lines[2] = ",".join(row)
    r = normalize("csv", "\n".join(lines))
    assert "invalid_csv_value" in codes(r, "error")
    assert [m.external_id for m in r.matches] == ["b"]
    bad = next(i for i in r.issues if i.code == "invalid_csv_value")
    assert "kills" in bad.message
    assert "line 3" in bad.message

    r2 = normalize("csv", "gameId,patch\nx,26.1\n")
    assert "csv_missing_columns" in codes(r2, "error")


def test_csv_inconsistent_game_fields_and_missing_team_row():
    text = to_csv(parse(make_match("a")))
    lines = text.splitlines()
    header = lines[0].split(",")
    pi = header.index("patch")
    row = lines[3].split(",")
    row[pi] = "26.11"
    lines[3] = ",".join(row)
    assert "invalid_csv_value" in codes(normalize("csv", "\n".join(lines)), "error")

    no_team = [ln for ln in text.splitlines() if ",TEAM," not in ln or ",BLUE," not in ln]
    r = normalize("csv", "\n".join(no_team))
    assert any("no TEAM row" in i.message for i in r.issues)


def test_demo_csv_fixture_normalises_cleanly():
    from .conftest import FIXTURES

    r = normalize("csv", (FIXTURES / "demo-rows.csv").read_text(encoding="utf-8"))
    assert r.summary.errors == 0
    assert r.summary.warnings == 0
    assert r.summary.accepted == 10
    assert r.dataset.demo is True
