import numpy as np
import pytest
from scipy import stats

from nexus_analytics.reports import macro_report

from .conftest import make_match, parse


def timeline(diffs: dict[int, int], last: int):
    return [{"minute": m, "blue": 10000 + diffs.get(m, 0), "red": 10000} for m in range(last + 1)]


def test_gold_curve_mean_and_t_interval():
    a = make_match("a", goldTimeline=timeline({14: 1000, 25: 3000}, 26), duration=26 * 60 + 10)
    b = make_match("b", goldTimeline=timeline({14: 3000, 25: 1000}, 26), duration=26 * 60 + 10)
    c = make_match("c", blue="Beta", red="Alpha", blue_won=False, goldTimeline=timeline({14: -2000}, 20),
                   duration=20 * 60 + 30)  # fmt: skip
    r = macro_report(parse(a, b, c), "Alpha")
    p14 = next(p for p in r.gold_diff_curve if p.minute == 14)
    values = np.array([1000, 3000, 2000])  # c is red: -(-2000)
    assert p14.n == 3
    assert p14.mean == pytest.approx(values.mean())
    half = stats.t.ppf(0.975, 2) * values.std(ddof=1) / np.sqrt(3)
    assert p14.lower == pytest.approx(values.mean() - half, abs=0.01)
    assert p14.upper == pytest.approx(values.mean() + half, abs=0.01)
    p26 = next(p for p in r.gold_diff_curve if p.minute == 26)
    assert p26.n == 2  # survivorship: game c ended at 20
    early = next(p for p in r.phases if p.phase == "early")
    gd14 = next(m for m in early.metrics if m.metric_id == "macro.early_gold_diff_at_14")
    assert gd14.value == pytest.approx(2000)
    lead = next(m for m in early.metrics if m.metric_id == "macro.early_lead_rate")
    assert lead.value == 1.0
    mid = next(p for p in r.phases if p.phase == "mid")
    swing = next(m for m in mid.metrics if m.metric_id == "macro.mid_gold_swing")
    assert swing.value == pytest.approx(((3000 - 1000) + (1000 - 3000)) / 2)
    assert swing.sample_size == 2


def test_single_game_curve_has_no_interval():
    r = macro_report(parse(make_match("a", goldTimeline=timeline({}, 22), duration=22 * 60 + 5)), "Alpha")
    assert r.gold_diff_curve[0].lower is None
    assert r.gold_diff_curve[0].n == 1


def test_objective_timings_and_phase_shares():
    events_a = [
        {"timestampSeconds": 200, "type": "KILL", "side": "RED"},
        {"timestampSeconds": 400, "type": "DRAGON", "side": "BLUE", "subtype": "OCEAN"},
        {"timestampSeconds": 900, "type": "DRAGON", "side": "RED", "subtype": "CLOUD"},
        {"timestampSeconds": 1600, "type": "BARON", "side": "BLUE"},
    ]
    events_b = [
        {"timestampSeconds": 100, "type": "KILL", "side": "BLUE"},
        {"timestampSeconds": 600, "type": "DRAGON", "side": "BLUE"},
        {"timestampSeconds": 650, "type": "VOID_GRUBS", "side": "RED", "count": 3},
    ]
    ms = parse(
        make_match("a", events=events_a, duration=1700),
        make_match("b", events=events_b, duration=1700),
        make_match("c", duration=1700),  # no events
    )
    r = macro_report(ms, "Alpha")
    dragon = next(o for o in r.objective_timings if o.type == "DRAGON")
    assert dragon.n == 2
    assert dragon.median_seconds == 500
    assert dragon.control_rate == 1.0
    kill = next(o for o in r.objective_timings if o.type == "KILL")
    assert kill.control_rate == 0.5
    elder = next(o for o in r.objective_timings if o.type == "ELDER")
    assert elder.n == 0
    assert elder.median_seconds is None
    early = next(p for p in r.phases if p.phase == "early")
    share = next(m for m in early.metrics if m.metric_id == "macro.early_objective_share")
    # < 840s: dragon(400, us), dragon(600, us), grubs(650, them, weight 3) -> 2/5
    assert share.value == pytest.approx(2 / 5)
    assert share.sample_size == 2
    assert share.coverage == pytest.approx(2 / 3)
    late = next(p for p in r.phases if p.phase == "late")
    lw = next(m for m in late.metrics if m.metric_id == "macro.late_game_win_rate")
    assert lw.value == 1.0
    assert lw.sample_size == 3


def test_macro_on_demo_data(demo_matches):
    r = macro_report(demo_matches, "Aurora Wolves")
    assert r.gold_diff_curve[0].mean == 0  # equal starting gold
    assert all(p.n >= 1 for p in r.gold_diff_curve)
    assert {o.type for o in r.objective_timings} >= {"DRAGON", "BARON", "VOID_GRUBS"}
