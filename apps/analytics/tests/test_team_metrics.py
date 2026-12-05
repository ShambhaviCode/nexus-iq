import pytest

from nexus_analytics.reports import comparison, scouting_report

from .conftest import make_match, parse


def metric(report, mid):
    return next(m for m in report.metrics if m.metric_id == mid)


@pytest.fixture
def four_games():
    # Alpha: blue W, red L, blue W, red W  -> 3/4; blue 2/2; red 1/2
    return parse(
        make_match(
            "g1", blue="Alpha", red="Beta", blue_won=True, played_at="2026-05-01T12:00:00Z",
            blue_stats={"firstDragon": True, "dragons": 3, "goldAt15": 25000, "barons": 1},
            red_stats={"firstDragon": False, "dragons": 1, "goldAt15": 24000, "barons": 0},
        ),
        make_match(
            "g2", blue="Beta", red="Alpha", blue_won=True, played_at="2026-05-02T12:00:00Z",
            blue_stats={"firstDragon": True, "dragons": 2, "goldAt15": 26000, "barons": 0},
            red_stats={"firstDragon": False, "dragons": 2, "goldAt15": 24000, "barons": 0},
        ),
        make_match(
            "g3", blue="Alpha", red="Gamma", blue_won=True, played_at="2026-05-03T12:00:00Z", duration=1200,
            blue_stats={"firstDragon": None, "dragons": None},
            red_stats={"dragons": 1},
        ),
        make_match(
            "g4", blue="Gamma", red="Alpha", blue_won=False, played_at="2026-05-04T12:00:00Z", duration=2400,
            blue_stats={"firstDragon": True, "dragons": 0, "goldAt15": 23000},
            red_stats={"firstDragon": False, "dragons": 1, "goldAt15": 22500},
        ),
    )  # fmt: skip


def test_win_rates_and_wilson(four_games):
    r = scouting_report(four_games, "Alpha")
    wr = metric(r, "results.win_rate")
    assert wr.value == 0.75
    assert (wr.sample_size, wr.coverage, wr.confidence) == (4, 1.0, "low")
    assert wr.detail["wilsonLower"] < 0.75 < wr.detail["wilsonUpper"]
    assert metric(r, "results.win_rate_blue").value == 1.0
    assert metric(r, "results.win_rate_red").value == 0.5
    assert r.record.wins == 3
    assert r.record.losses == 1
    assert r.window.games == 4
    assert r.team_name == "Alpha"


def test_rates_exclude_unknown_and_report_coverage(four_games):
    r = scouting_report(four_games, "Alpha")
    fd = metric(r, "objectives.first_dragon_rate")
    # g1 true, g2 false, g3 unknown (excluded), g4 false
    assert fd.value == pytest.approx(1 / 3)
    assert fd.sample_size == 3
    assert fd.coverage == 0.75
    assert "g3" not in fd.source_match_ids


def test_shares(four_games):
    r = scouting_report(four_games, "Alpha")
    ds = metric(r, "objectives.dragon_share")
    # g1 3 vs 1, g2 2 vs 2, g3 excluded (own unknown), g4 1 vs 0 -> 6 / 9
    assert ds.value == pytest.approx(6 / 9)
    assert ds.sample_size == 3
    assert ds.detail == {"team": 6, "opponent": 3}
    bs = metric(r, "objectives.baron_share")
    # barons known only in g1 (1 vs 0) and g2 (0 vs 0) -> 1/1
    assert bs.value == 1.0
    assert bs.sample_size == 2


def test_share_with_no_objectives_explains_null():
    ms = parse(make_match("x", blue_stats={"barons": 0}, red_stats={"barons": 0}))
    bs = metric(scouting_report(ms, "Alpha"), "objectives.baron_share")
    assert bs.value is None
    assert bs.confidence == "low"
    assert "no barons" in bs.missing_reason


def test_gold_diff_and_comeback(four_games):
    r = scouting_report(four_games, "Alpha")
    gd = metric(r, "economy.gold_diff_at_15")
    # g1 +1000, g2 -2000 (red), g3 unknown, g4 -500 (red: 22500-23000)
    assert gd.value == pytest.approx((1000 - 2000 - 500) / 3)
    assert gd.sample_size == 3
    cb = metric(r, "economy.comeback_rate")
    # behind at 15: g2 (lost), g4 (won) -> 1/2
    assert cb.value == 0.5
    assert cb.sample_size == 2
    assert cb.coverage == 0.75
    th = metric(r, "economy.throw_rate")
    # ahead by >= 1000: g1 (won) -> 0/1
    assert th.value == 0.0
    assert th.sample_size == 1


def test_gold_diff_falls_back_to_timeline_frame():
    timeline = [{"minute": m, "blue": 2500 + m * 2000, "red": 2500 + m * 1900} for m in range(0, 26)]
    ms = parse(make_match("t", goldTimeline=timeline))
    gd = metric(scouting_report(ms, "Alpha"), "economy.gold_diff_at_10")
    assert gd.value == 1000


def test_durations_and_kills_per_minute(four_games):
    r = scouting_report(four_games, "Alpha")
    assert metric(r, "tempo.avg_duration_wins").value == pytest.approx((1800 + 1200 + 2400) / 3)
    assert metric(r, "tempo.avg_duration_losses").value == 1800
    kpm = metric(r, "tempo.kills_per_minute")
    # 5 kills per game (players each 1) over 30+30+20+40 minutes
    assert kpm.value == pytest.approx(20 / 120, abs=1e-6)  # values are rounded to 6 dp


def test_missing_gold_everywhere_gives_null_with_reason():
    ms = parse(make_match("a"), make_match("b"))
    gd = metric(scouting_report(ms, "Alpha"), "economy.gold_diff_at_20")
    assert gd.value is None
    assert gd.sample_size == 0
    assert gd.coverage == 0
    assert gd.confidence == "low"
    assert gd.missing_reason
    cb = metric(scouting_report(ms, "Alpha"), "economy.comeback_rate")
    assert cb.value is None


def test_recent_matches_and_window(four_games):
    r = scouting_report(four_games, "Alpha")
    assert [m.match_id for m in r.recent_matches] == ["g4", "g3", "g2", "g1"]
    assert r.recent_matches[0].opponent == "Gamma"
    assert r.recent_matches[0].gold_diff_at15 == -500
    assert r.window.patches == ["26.10"]


def test_compare_and_head_to_head(four_games):
    c = comparison(four_games, ["Alpha", "Beta"])
    assert c.head_to_head.games == 2
    assert (c.head_to_head.wins_a, c.head_to_head.wins_b) == (1, 1)
    assert c.teams[1].team_name == "Beta"
    assert c.teams[0].metrics[0].metric_id == "results.win_rate"


def test_team_identified_by_team_id_when_present():
    raw = make_match("x")
    raw["teams"][0]["teamId"] = "uuid-a"
    raw["teams"][1]["teamId"] = "uuid-b"
    r = scouting_report(parse(raw), "uuid-a")
    assert r.team_name == "Alpha"


def test_subset_metrics_report_complete_coverage_for_their_own_population(demo_matches):
    """Side splits and win/loss durations are measured over their own subset, which always has the
    inputs: coverage must be 1.0 so confidence depends only on the subset's sample size.
    Regression: coverage was computed against the whole window, wrongly marking e.g. blue-side
    win rate as low-sample."""
    team = demo_matches[0].teams[0].name
    report = scouting_report(demo_matches, team)
    by_id = {m.metric_id: m for m in report.metrics}
    subset_metrics = (
        "results.win_rate_blue",
        "results.win_rate_red",
        "tempo.avg_duration_wins",
        "tempo.avg_duration_losses",
    )
    for metric_id in subset_metrics:
        m = by_id[metric_id]
        assert m.value is not None, metric_id
        assert m.coverage == 1.0, metric_id
        if m.sample_size >= 10:
            assert m.confidence == "high", metric_id
