import pytest

from nexus_analytics.reports import scouting_report

from .conftest import make_match, parse, standard_draft


def pm(summary, mid):
    return next(m for m in summary.metrics if m.metric_id == mid)


def test_player_metrics_known_answers():
    raw = make_match("p1", duration=1800)
    mid = raw["teams"][0]["players"][2]
    mid.update(
        kills=6, deaths=2, assists=4, cs=270, gold=15000, damageToChampions=30000, visionScore=45, csAt10=95
    )
    for p in raw["teams"][0]["players"]:
        if p is not mid:
            p.update(kills=1, gold=10000, damageToChampions=10000)
    raw["teams"][1]["players"][2]["csAt10"] = 85
    r = scouting_report(parse(raw), "Alpha")
    s = next(p for p in r.players if p.role == "MID")
    assert pm(s, "player.kda").value == 5.0
    assert pm(s, "player.cs_per_min").value == 9.0
    assert pm(s, "player.gold_share").value == pytest.approx(15000 / 55000)
    assert pm(s, "player.damage_share").value == pytest.approx(30000 / 70000)
    assert pm(s, "player.kill_participation").value == pytest.approx(10 / 10)  # team kills = 6 + 4*1
    assert pm(s, "player.vision_per_min").value == 1.5
    assert pm(s, "player.cs_diff_at_10").value == 10
    assert s.champion_pool[0].champion == "Ahri"


def test_gold_share_excludes_games_with_partial_team_gold():
    a = make_match("a")
    b = make_match("b", played_at="2026-05-02T12:00:00Z")
    b["teams"][0]["players"][4]["gold"] = None
    r = scouting_report(parse(a, b), "Alpha")
    top = next(p for p in r.players if p.role == "TOP")
    gs = pm(top, "player.gold_share")
    assert gs.sample_size == 1
    assert gs.coverage == 0.5
    assert gs.source_match_ids == ["a"]


def test_draft_tendencies_and_bans_fallback():
    with_draft = make_match("d1", draft=standard_draft())
    no_draft = make_match("d2", played_at="2026-05-02T12:00:00Z")
    no_draft["teams"][0]["bans"] = ["Zed", "Yasuo"]
    no_draft["teams"][1]["bans"] = ["Zed"]
    r = scouting_report(parse(with_draft, no_draft), "Alpha")
    # Blue's first pick in the standard order is sequence 7 -> first BLUE pick champion.
    assert [(c.champion, c.count) for c in r.draft.first_pick_priority] == [("Aatrox", 1)]
    bans_by = {c.champion: c.count for c in r.draft.bans_by}
    assert bans_by["Zed"] == 1
    assert bans_by["Yasuo"] == 1
    assert bans_by["Ksante1"] == 1  # blue's first ban in the standard draft
    usage = {u.champion: u for u in r.champions}
    assert usage["Ahri"].picks == 2
    assert usage["Ahri"].wins == 2
    assert usage["Ahri"].roles == ["MID"]
    assert usage["Zed"].bans_against == 1
