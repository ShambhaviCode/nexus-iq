"""Deterministic synthetic dataset generator (clearly labelled demo data, fictional teams/players).

Usage:
    python -m nexus_analytics.demo.generator --out fixtures/demo/demo-dataset.json --seed 2026 \
        --csv-out fixtures/demo/demo-rows.csv --csv-games 10

Determinism: all randomness flows from one numpy Generator seeded by --seed, no set iteration order is
relied upon, and generatedAt is a fixed timestamp, so the same seed produces byte-identical output.
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

from ..models import ROLES, MatchDataset
from ..normalize.csv_import import to_csv
from ..normalize.validation import STANDARD_DRAFT_ORDER
from .roster import CHAMPION_POOLS, TEAMS, DemoPlayer, DemoTeam

DATASET_NAME = "Nexus IQ demo dataset — synthetic, not real matches"
CSV_DATASET_NAME = "Nexus IQ demo CSV fixture — synthetic, not real matches"
GENERATED_AT = "2026-12-01T00:00:00Z"
REGION = "DEMO"
MISSING_TIMELINE_RATE = 0.06
DRAGON_ELEMENTS = ["INFERNAL", "MOUNTAIN", "OCEAN", "CLOUD", "HEXTECH", "CHEMTECH"]

SPLITS = [
    # name, season, first match day, patches (switch at the midpoint of the split)
    ("Demo Split Spring", "2026", datetime(2026, 5, 4, 9, 0, tzinfo=UTC), ["26.10", "26.11"]),
    ("Demo Split Summer", "2026", datetime(2026, 7, 6, 9, 0, tzinfo=UTC), ["26.12"]),
]

ROLE_KILL_WEIGHT = {"TOP": 1.0, "JUNGLE": 1.1, "MID": 1.3, "BOTTOM": 1.5, "SUPPORT": 0.3}
ROLE_DEATH_WEIGHT = {"TOP": 1.1, "JUNGLE": 1.0, "MID": 1.0, "BOTTOM": 1.1, "SUPPORT": 1.3}
ROLE_CS_PER_MIN = {"TOP": 8.4, "JUNGLE": 6.0, "MID": 8.9, "BOTTOM": 9.6, "SUPPORT": 1.4}
ROLE_GOLD_SHARE = {"TOP": 0.205, "JUNGLE": 0.19, "MID": 0.225, "BOTTOM": 0.255, "SUPPORT": 0.125}
ROLE_DAMAGE = {"TOP": 1.0, "JUNGLE": 0.75, "MID": 1.25, "BOTTOM": 1.3, "SUPPORT": 0.45}
ROLE_VISION = {"TOP": 1.0, "JUNGLE": 1.7, "MID": 1.1, "BOTTOM": 1.0, "SUPPORT": 2.9}


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


class Generator:
    def __init__(self, seed: int):
        self.rng = np.random.default_rng(seed)
        self.game_no = 0
        self.series_no = 0

    # ------------------------------------------------------------------ primitives
    def chance(self, p: float) -> bool:
        return bool(self.rng.random() < p)

    def pick(self, items: list[Any], weights: list[float] | None = None) -> Any:
        if weights is None:
            return items[int(self.rng.integers(0, len(items)))]
        w = np.asarray(weights, dtype=float)
        return items[int(self.rng.choice(len(items), p=w / w.sum()))]

    def randint(self, lo: int, hi: int) -> int:
        """Inclusive bounds."""
        return int(self.rng.integers(lo, hi + 1))

    # ------------------------------------------------------------------ draft
    def draft(self, blue: DemoTeam, red: DemoTeam, locked: set[str]):
        """Standard 20-step pro draft. `locked` = champions picked earlier in the series (hard fearless)."""
        teams = {"BLUE": blue, "RED": red}
        used: set[str] = set()
        roles_left = {"BLUE": list(ROLES), "RED": list(ROLES)}
        picks: dict[str, dict[str, str]] = {"BLUE": {}, "RED": {}}
        first_pick_done = {"BLUE": False, "RED": False}
        actions = []

        def available(champs: list[str] | tuple[str, ...]) -> list[str]:
            return [c for c in champs if c not in used and c not in locked]

        for seq, (side, action) in enumerate(STANDARD_DRAFT_ORDER, start=1):
            team = teams[side]
            opp_side = "RED" if side == "BLUE" else "BLUE"
            if action == "BAN":
                # Target opponents' comfort picks for roles they still need to fill.
                targets: list[str] = []
                weights: list[float] = []
                for p in teams[opp_side].players:
                    if p.role not in roles_left[opp_side]:
                        continue
                    for i, c in enumerate(available(p.signature)):
                        targets.append(c)
                        weights.append(4.0 if i == 0 else 2.0 / (1 + i))
                if not targets:
                    targets = available([c for r in ROLES for c in CHAMPION_POOLS[r]])
                    weights = [1.0] * len(targets)
                champ = self.pick(targets, weights)
            else:
                if not first_pick_done[side] and team.first_pick_role in roles_left[side]:
                    role = team.first_pick_role
                else:
                    role = self.pick(roles_left[side])
                player = next(p for p in team.players if p.role == role)
                champ = self._choose_pick(team, player, role, available, not first_pick_done[side])
                roles_left[side].remove(role)
                picks[side][role] = champ
                first_pick_done[side] = True
            used.add(champ)
            actions.append({"sequence": seq, "side": side, "action": action, "champion": champ})
        return actions, picks

    def _choose_pick(self, team: DemoTeam, player: DemoPlayer, role: str, available, first: bool) -> str:
        pool = available(CHAMPION_POOLS[role])
        weights = []
        for c in pool:
            w = 1.0
            if c in player.signature:
                w += 8.0 / (1 + player.signature.index(c))
            if first and c in team.first_pick_favourites:
                w += 25.0
            weights.append(w)
        return self.pick(pool, weights)

    # ------------------------------------------------------------------ game
    def game(self, blue: DemoTeam, red: DemoTeam, locked: set[str], meta: dict[str, Any]) -> dict[str, Any]:
        self.game_no += 1
        draft, picks = self.draft(blue, red, locked)
        timeline, end_minute = self._gold(blue, red)
        gd_end = timeline[end_minute][0] - timeline[end_minute][1]
        late_term = (blue.late - red.late) * (1.6 if end_minute > 30 else 0.6)
        blue_won = self.chance(sigmoid(gd_end / 2300 + late_term))
        duration = end_minute * 60 + self.randint(5, 59)

        def gd_at_s(t: int) -> int:
            m = min(t // 60, end_minute)
            return timeline[m][0] - timeline[m][1]

        events, kills = self._events(blue, red, duration, end_minute, blue_won, gd_at_s, timeline)
        teams = []
        last_income = [timeline[end_minute][i] - timeline[end_minute - 1][i] for i in (0, 1)]
        for idx, (side, team) in enumerate((("BLUE", blue), ("RED", red))):
            won = blue_won if side == "BLUE" else not blue_won
            opp = red if side == "BLUE" else blue
            total_gold = timeline[end_minute][idx] + int(last_income[idx] * (duration - end_minute * 60) / 60)
            stats = self._stats(events, side, timeline, idx, total_gold)
            players = self._players(team, opp, side, won, picks[side], kills, duration, stats)
            teams.append(
                {
                    "side": side,
                    "name": team.name,
                    "shortName": team.short,
                    "won": won,
                    "stats": stats,
                    "players": players,
                    "bans": None,
                }
            )
        missing = self.chance(MISSING_TIMELINE_RATE)
        return {
            "externalId": f"DEMO-G-{self.game_no:04d}",
            "tournament": meta["tournament"],
            "series": meta["series"],
            "patch": meta["patch"],
            "playedAt": iso(meta["played_at"]),
            "durationSeconds": duration,
            "teams": teams,
            "draft": draft,
            "goldTimeline": None
            if missing
            else [{"minute": m, "blue": b, "red": r} for m, (b, r) in enumerate(timeline)],
            "events": None if missing else events,
        }

    def _gold(self, blue: DemoTeam, red: DemoTeam) -> tuple[list[tuple[int, int]], int]:
        gold = [(2500, 2500)]
        gd = 0.0
        minute = 0
        while True:
            minute += 1
            if minute <= 14:
                drift = (blue.early - red.early) * 240
            elif minute <= 25:
                drift = ((blue.early - red.early) * 0.3 + (blue.late - red.late) * 0.7) * 200
            else:
                drift = (blue.late - red.late) * 260
            delta = drift + gd * 0.02 + float(self.rng.normal(0, 380))
            base = float(self.rng.uniform(1650, 2050))
            inc_b = max(700, round(base + delta / 2))
            inc_r = max(700, round(base - delta / 2))
            b, r = gold[-1][0] + inc_b, gold[-1][1] + inc_r
            gold.append((b, r))
            gd = b - r
            if minute >= 23:
                hazard = 0.035 + min(abs(gd), 12000) / 45000 + (0.08 if minute > 35 else 0.0)
                if minute >= 48 or self.chance(hazard):
                    return gold, minute

    def _events(self, blue, red, duration, end_minute, blue_won, gd_at_s, timeline):
        events: list[dict[str, Any]] = []
        kills: list[tuple[str, int]] = []  # (side, t)

        def ev(t: int, etype: str, side: str, subtype: str | None = None, count: int | None = None):
            events.append(
                {"timestampSeconds": t, "type": etype, "side": side, "subtype": subtype, "count": count}
            )

        def side_by(p_blue: float) -> str:
            return "BLUE" if self.chance(min(0.97, max(0.03, p_blue))) else "RED"

        # Kills, minute by minute, favouring the side gaining gold that minute.
        for m in range(1, end_minute + 1):
            lam = 0.55 + (0.25 if m > 14 else 0) + (0.15 if m > 25 else 0)
            swing = (timeline[m][0] - timeline[m][1]) - (timeline[m - 1][0] - timeline[m - 1][1])
            for _ in range(int(self.rng.poisson(lam))):
                t = min(duration - 1, (m - 1) * 60 + self.randint(0, 59))
                if t < 75:
                    continue
                side = side_by(sigmoid(swing / 500 + gd_at_s(t) / 9000))
                kills.append((side, t))
                ev(t, "KILL", side)

        early_edge = (blue.early - red.early) * 3
        obj_edge = (blue.objectives - red.objectives) * 2.5
        # Void grubs: two camps of three.
        for lo, hi in ((360, 480), (600, 780)):
            t = self.randint(lo, hi)
            if t < duration - 60:
                ev(t, "VOID_GRUBS", side_by(sigmoid(early_edge + gd_at_s(t) / 2500)), count=3)
        # Dragons until a soul (4), then elder dragons.
        elements = list(self.rng.permutation(DRAGON_ELEMENTS))
        rift = elements[2]
        taken = {"BLUE": 0, "RED": 0}
        spawn, n = 300, 0
        soul_time = None
        while spawn < duration - 30 and max(taken.values()) < 4:
            t = spawn + self.randint(15, 150)
            if t >= duration - 5:
                break
            side = side_by(sigmoid(obj_edge + gd_at_s(t) / 3000))
            ev(t, "DRAGON", side, subtype=str(elements[n] if n < 2 else rift))
            taken[side] += 1
            n += 1
            spawn = t + 300
            if taken[side] == 4:
                soul_time = t
        if soul_time is not None:
            spawn = soul_time + 360
            while spawn < duration - 30 and self.chance(0.65):
                t = spawn + self.randint(20, 120)
                if t >= duration - 5:
                    break
                ev(t, "ELDER", side_by(sigmoid(gd_at_s(t) / 2500)))
                spawn = t + 360
        # Rift Herald (one per game after 14:00).
        t = self.randint(900, 1140)
        if t < duration - 30:
            ev(t, "HERALD", side_by(sigmoid(early_edge * 0.7 + obj_edge * 0.5 + gd_at_s(t) / 3000)))
        # Baron(s): leader-favoured.
        t = self.randint(1320, 1800)
        if t < duration - 60 and self.chance(0.85):
            ev(t, "BARON", side_by(sigmoid(gd_at_s(t) / 2000 + (blue.late - red.late) * 1.5)))
            t2 = t + 360 + self.randint(0, 240)
            if t2 < duration - 60 and self.chance(0.5):
                ev(t2, "BARON", side_by(sigmoid(gd_at_s(t2) / 2000)))
        # Towers.
        winner, loser = ("BLUE", "RED") if blue_won else ("RED", "BLUE")
        gd_end = abs(timeline[end_minute][0] - timeline[end_minute][1])
        n_win = min(11, self.randint(7, 11))
        n_lose = int(np.clip(round(float(self.rng.normal(3.5 - gd_end / 4000, 1.8))), 0, 8))
        first_t = self.randint(600, 900)
        first_side = side_by(sigmoid(early_edge * 0.8 + gd_at_s(first_t) / 2500))
        if first_side == loser and n_lose == 0:
            first_side = winner
        tower_times = {
            winner: sorted(self.randint(first_t + 20, duration - 100) for _ in range(n_win - 2))
            + sorted(self.randint(duration - 90, duration - 10) for _ in range(2)),
            loser: sorted(
                self.randint(first_t + 20, max(first_t + 21, duration - 150)) for _ in range(n_lose)
            ),
        }
        tower_times[first_side][0] = first_t
        for side, times in tower_times.items():
            for t in times:
                ev(t, "TOWER", side)
        # Inhibitors.
        for _ in range(self.randint(1, 3)):
            ev(self.randint(duration - 300, duration - 15), "INHIBITOR", winner)
        if duration > 1800 and self.chance(0.12):
            ev(self.randint(1500, duration - 200), "INHIBITOR", loser)

        events.sort(key=lambda e: (e["timestampSeconds"], e["type"], e["side"]))
        for e in events:
            if e["subtype"] is None:
                del e["subtype"]
            if e["count"] is None:
                del e["count"]
        return events, kills

    def _stats(self, events, side, timeline, idx, total_gold) -> dict[str, Any]:
        def count(etype: str) -> int:
            return sum(e.get("count", 1) for e in events if e["type"] == etype and e["side"] == side)

        def first(etype: str) -> bool:
            firsts = [e for e in events if e["type"] == etype]
            return bool(firsts) and firsts[0]["side"] == side

        opp = "RED" if side == "BLUE" else "BLUE"
        return {
            "kills": sum(1 for e in events if e["type"] == "KILL" and e["side"] == side),
            "deaths": sum(1 for e in events if e["type"] == "KILL" and e["side"] == opp),
            "towers": count("TOWER"),
            "inhibitors": count("INHIBITOR"),
            "dragons": count("DRAGON"),
            "heralds": count("HERALD"),
            "voidGrubs": count("VOID_GRUBS"),
            "barons": count("BARON"),
            "elders": count("ELDER"),
            "firstBlood": first("KILL"),
            "firstTower": first("TOWER"),
            "firstDragon": first("DRAGON"),
            "firstHerald": first("HERALD"),
            "firstBaron": first("BARON"),
            "goldAt10": timeline[10][idx],
            "goldAt15": timeline[15][idx],
            "goldAt20": timeline[20][idx],
            "totalGold": total_gold,
        }

    def _players(self, team, opp, side, won, picks, kills, duration, stats) -> list[dict[str, Any]]:
        minutes = duration / 60
        by_role = {p.role: p for p in team.players}
        k = dict.fromkeys(ROLES, 0)
        d = dict.fromkeys(ROLES, 0)
        a = dict.fromkeys(ROLES, 0)
        for kill_side, _ in kills:
            if kill_side == side:
                killer = self.pick(list(ROLES), [ROLE_KILL_WEIGHT[r] for r in ROLES])
                k[killer] += 1
                others = [r for r in ROLES if r != killer]
                for r in self.rng.choice(others, size=int(self.rng.binomial(4, 0.55)), replace=False):
                    a[str(r)] += 1
            else:
                victim = self.pick(list(ROLES), [ROLE_DEATH_WEIGHT[r] for r in ROLES])
                d[victim] += 1

        shares = np.array([ROLE_GOLD_SHARE[r] * float(self.rng.normal(1, 0.04)) for r in ROLES])
        shares /= shares.sum()
        gold = _split(stats["totalGold"], shares)
        gold10 = _split(stats["goldAt10"], shares)
        edge = team.early - opp.early
        out = []
        for i, role in enumerate(ROLES):
            win_f = 1.03 if won else 0.97
            cs = int(ROLE_CS_PER_MIN[role] * minutes * float(self.rng.normal(1, 0.06)) * win_f)
            cs10 = max(0, int(ROLE_CS_PER_MIN[role] * 10 * float(self.rng.normal(1, 0.07)) + edge * 8))
            dmg = int(
                ROLE_DAMAGE[role] * minutes * 620 * float(self.rng.normal(1, 0.15)) * (1 + 0.04 * k[role])
            )
            vision = int(ROLE_VISION[role] * minutes * float(self.rng.normal(1, 0.12)))
            out.append(
                {
                    "handle": by_role[role].handle,
                    "role": role,
                    "champion": picks[role],
                    "kills": k[role],
                    "deaths": d[role],
                    "assists": a[role],
                    "cs": max(0, cs),
                    "gold": gold[i],
                    "damageToChampions": max(0, dmg),
                    "visionScore": max(0, vision),
                    "csAt10": cs10,
                    "goldAt10": gold10[i],
                }
            )
        return out

    # ------------------------------------------------------------------ schedule
    def series(
        self, a: DemoTeam, b: DemoTeam, fmt: str, start: datetime, tournament, patch
    ) -> tuple[list, DemoTeam]:
        self.series_no += 1
        need = {"BO3": 2, "BO5": 3}[fmt]
        wins = {a.name: 0, b.name: 0}
        locked: set[str] = set()
        blue, red = (a, b) if self.chance(0.5) else (b, a)
        games = []
        game_number = 0
        while max(wins.values()) < need:
            game_number += 1
            meta = {
                "tournament": tournament,
                "series": {
                    "externalId": f"DEMO-S-{self.series_no:03d}",
                    "format": fmt,
                    "gameNumber": game_number,
                },
                "patch": patch,
                "played_at": start + timedelta(minutes=55 * (game_number - 1)),
            }
            g = self.game(blue, red, locked, meta)
            games.append(g)
            for t in g["teams"]:
                locked.update(p["champion"] for p in t["players"])
            winner = blue if g["teams"][0]["won"] else red
            loser = red if winner is blue else blue
            wins[winner.name] += 1
            blue, red = loser, winner  # loser chooses blue side next game
        champion = a if wins[a.name] == need else b
        return games, champion

    def dataset(self) -> dict[str, Any]:
        matches: list[dict[str, Any]] = []
        for name, season, first_day, patches in SPLITS:
            tournament = {"name": name, "season": season, "region": REGION}
            pairs = list(itertools.combinations(range(len(TEAMS)), 2))
            order = [pairs[i] for i in self.rng.permutation(len(pairs))]
            series_wins = dict.fromkeys(range(len(TEAMS)), 0)
            for i, (x, y) in enumerate(order):
                start = first_day + timedelta(days=i // 4, hours=4 * (i % 4))
                patch = patches[min(len(patches) - 1, i * len(patches) // len(order))]
                games, winner = self.series(TEAMS[x], TEAMS[y], "BO3", start, tournament, patch)
                matches.extend(games)
                series_wins[TEAMS.index(winner)] += 1
            ranked = sorted(series_wins, key=lambda t: (-series_wins[t], t))
            final_start = first_day + timedelta(days=len(order) // 4 + 3)
            games, _ = self.series(
                TEAMS[ranked[0]], TEAMS[ranked[1]], "BO5", final_start, tournament, patches[-1]
            )
            matches.extend(games)
        return {
            "schemaVersion": "nexus.match-dataset/v1",
            "dataset": {
                "name": DATASET_NAME,
                "demo": True,
                "source": "nexus_analytics.demo.generator",
                "generatedAt": GENERATED_AT,
            },
            "matches": matches,
        }


def _split(total: int, shares: np.ndarray) -> list[int]:
    parts = [int(total * s) for s in shares]
    parts[-1] += total - sum(parts)
    return parts


def generate(seed: int = 2026) -> dict[str, Any]:
    return Generator(seed).dataset()


def dumps(doc: dict[str, Any]) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--csv-out", type=Path)
    parser.add_argument("--csv-games", type=int, default=10)
    args = parser.parse_args()

    doc = generate(args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(dumps(doc), encoding="utf-8")
    print(f"wrote {len(doc['matches'])} games to {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)")
    if args.csv_out:
        parsed = MatchDataset.model_validate(doc)
        csv_meta = parsed.dataset.model_copy(update={"name": CSV_DATASET_NAME})
        args.csv_out.parent.mkdir(parents=True, exist_ok=True)
        args.csv_out.write_text(to_csv(parsed.matches[: args.csv_games], csv_meta), encoding="utf-8")
        print(f"wrote {args.csv_games} games to {args.csv_out}")


if __name__ == "__main__":
    main()
