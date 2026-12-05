import json
from collections import Counter

from nexus_analytics.demo.generator import DATASET_NAME, dumps, generate
from nexus_analytics.demo.roster import TEAMS
from nexus_analytics.normalize import normalize
from nexus_analytics.normalize.validation import STANDARD_DRAFT_ORDER

from .conftest import FIXTURES


def test_same_seed_is_byte_identical_and_matches_committed_fixture():
    a = dumps(generate(2026))
    assert a == dumps(generate(2026))
    assert a == (FIXTURES / "demo-dataset.json").read_text(encoding="utf-8")
    assert dumps(generate(7)) != a


def test_dataset_is_labelled_demo_and_fictional(demo_text):
    d = json.loads(demo_text)
    assert d["dataset"]["demo"] is True
    assert d["dataset"]["name"] == DATASET_NAME
    assert "synthetic" in d["dataset"]["name"]
    names = {t["name"] for m in d["matches"] for t in m["teams"]}
    assert names == {t.name for t in TEAMS}
    assert all(m["externalId"].startswith("DEMO-") for m in d["matches"])


def test_dataset_normalises_with_zero_errors_or_warnings(demo_text):
    r = normalize("json", demo_text)
    assert r.summary.errors == 0
    assert r.summary.warnings == 0
    assert r.summary.accepted == r.summary.received >= 120
    missing = sum(1 for m in r.matches if m.gold_timeline is None)
    assert 0 < missing <= 0.1 * len(r.matches)
    assert all((m.gold_timeline is None) == (m.events is None) for m in r.matches)


def test_standard_draft_order_and_hard_fearless(demo_text):
    d = json.loads(demo_text)
    by_series: dict[str, list] = {}
    for m in d["matches"]:
        order = tuple((a["side"], a["action"]) for a in sorted(m["draft"], key=lambda a: a["sequence"]))
        assert order == STANDARD_DRAFT_ORDER
        by_series.setdefault(m["series"]["externalId"], []).append(m)
    formats = Counter()
    for games in by_series.values():
        games.sort(key=lambda m: m["series"]["gameNumber"])
        formats[games[0]["series"]["format"]] += 1
        seen: set[str] = set()
        for g in games:
            picks = [p["champion"] for t in g["teams"] for p in t["players"]]
            assert not (set(picks) & seen), f"fearless violated in {g['externalId']}"
            seen.update(picks)
        need = 2 if games[0]["series"]["format"] == "BO3" else 3
        wins = Counter(t["name"] for g in games for t in g["teams"] if t["won"])
        assert max(wins.values()) == need
    assert formats["BO3"] >= 50
    assert formats["BO5"] >= 2


def test_stats_are_consistent_with_events(demo_matches):
    for m in demo_matches:
        if m.events is None:
            continue
        for t in m.teams:
            kills = sum(1 for e in m.events if e.type == "KILL" and e.side == t.side)
            assert t.stats.kills == kills == sum(p.kills for p in t.players)
            assert sum(p.gold for p in t.players) == t.stats.total_gold
            assert sum(p.gold_at10 for p in t.players) == t.stats.gold_at10
        frame15 = next(f for f in m.gold_timeline if f.minute == 15)
        assert m.team("BLUE").stats.gold_at15 == frame15.blue


def test_team_strengths_produce_signal(demo_matches):
    from nexus_analytics.reports import scouting_report

    def val(team, mid):
        r = scouting_report(demo_matches, team)
        return next(m for m in r.metrics if m.metric_id == mid).value

    assert val("Aurora Wolves", "economy.gold_diff_at_15") > val("Cinder Vale", "economy.gold_diff_at_15")
    assert val("Nightjar Collective", "objectives.dragon_share") > 0.6
    assert val("Ironroot", "results.win_rate") < 0.4
