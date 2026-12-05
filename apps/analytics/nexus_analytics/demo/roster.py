"""Fictional teams and players for the demo dataset, plus role champion pools.

Team and player names are invented. Champion names are League of Legends game data.
"""

from __future__ import annotations

from dataclasses import dataclass

CHAMPION_POOLS: dict[str, list[str]] = {
    "TOP": [
        "Aatrox", "Ambessa", "Camille", "Darius", "Fiora", "Gangplank", "Gnar", "Gragas", "Gwen", "Irelia",
        "Jax", "Jayce", "K'Sante", "Kennen", "Kled", "Malphite", "Mordekaiser", "Ornn", "Renekton", "Riven",
        "Rumble", "Sett", "Shen", "Sion", "Urgot", "Yorick",
    ],
    "JUNGLE": [
        "Bel'Veth", "Diana", "Elise", "Graves", "Hecarim", "Ivern", "Jarvan IV", "Kha'Zix", "Kindred",
        "Lee Sin",
        "Lillia", "Maokai", "Nidalee", "Nocturne", "Pantheon", "Rek'Sai", "Rengar", "Sejuani", "Skarner",
        "Talon", "Trundle", "Vi", "Viego", "Volibear", "Wukong", "Xin Zhao", "Zac",
    ],
    "MID": [
        "Ahri", "Akali", "Anivia", "Annie", "Aurelion Sol", "Aurora", "Azir", "Cassiopeia", "Corki", "Galio",
        "Hwei", "LeBlanc", "Lissandra", "Mel", "Orianna", "Ryze", "Sylas", "Syndra", "Taliyah",
        "Twisted Fate",
        "Vex", "Viktor", "Yasuo", "Yone", "Zoe",
    ],
    "BOTTOM": [
        "Aphelios", "Ashe", "Caitlyn", "Draven", "Ezreal", "Jhin", "Jinx", "Kai'Sa", "Kalista", "Kog'Maw",
        "Lucian", "Miss Fortune", "Nilah", "Samira", "Sivir", "Smolder", "Tristana", "Twitch", "Varus",
        "Vayne",
        "Xayah", "Zeri", "Ziggs",
    ],
    "SUPPORT": [
        "Alistar", "Bard", "Blitzcrank", "Braum", "Janna", "Karma", "Leona", "Lulu", "Milio", "Nami",
        "Nautilus", "Neeko", "Poppy", "Pyke", "Rakan", "Rell", "Renata Glasc", "Senna", "Seraphine", "Soraka",
        "Taric", "Thresh", "Yuumi", "Zilean",
    ],
}  # fmt: skip


@dataclass(frozen=True)
class DemoPlayer:
    handle: str
    role: str
    signature: tuple[str, ...]  # most-played champions, in order of preference


@dataclass(frozen=True)
class DemoTeam:
    name: str
    short: str
    early: float  # 0..1 laning / early-game strength
    late: float  # 0..1 teamfight / late-game strength
    objectives: float  # 0..1 neutral-objective focus (dragons, heralds)
    first_pick_role: str  # role the team likes to secure with its first pick
    first_pick_favourites: tuple[str, ...]
    players: tuple[DemoPlayer, ...]


def _p(handle: str, role: str, *sig: str) -> DemoPlayer:
    return DemoPlayer(handle, role, sig)


TEAMS: tuple[DemoTeam, ...] = (
    DemoTeam("Aurora Wolves", "AUR", 0.80, 0.40, 0.55, "JUNGLE", ("Lee Sin", "Xin Zhao"), (
        _p("Halvardine", "TOP", "Renekton", "Jayce", "Rumble", "Gnar"),
        _p("Brindlefox", "JUNGLE", "Lee Sin", "Xin Zhao", "Elise", "Nidalee", "Pantheon"),
        _p("Seravelle", "MID", "LeBlanc", "Akali", "Sylas", "Corki"),
        _p("Kitemark", "BOTTOM", "Draven", "Lucian", "Kalista", "Samira"),
        _p("Mossling", "SUPPORT", "Leona", "Pyke", "Nautilus", "Rakan"),
    )),
    DemoTeam("Cinder Vale", "CVL", 0.40, 0.80, 0.60, "MID", ("Azir", "Orianna"), (
        _p("Ashgrove", "TOP", "Ornn", "K'Sante", "Sion", "Malphite"),
        _p("Cinderhart", "JUNGLE", "Sejuani", "Maokai", "Ivern", "Zac"),
        _p("Vellichor", "MID", "Azir", "Orianna", "Aurelion Sol", "Viktor", "Cassiopeia"),
        _p("Emberlyn", "BOTTOM", "Aphelios", "Jinx", "Kog'Maw", "Twitch", "Smolder"),
        _p("Tallowick", "SUPPORT", "Lulu", "Braum", "Milio", "Janna"),
    )),
    DemoTeam("Halcyon Six", "HAL", 0.65, 0.65, 0.65, "BOTTOM", ("Kai'Sa", "Varus"), (
        _p("Quietbrook", "TOP", "K'Sante", "Aatrox", "Gwen", "Jax"),
        _p("Larkspire", "JUNGLE", "Viego", "Vi", "Wukong", "Skarner"),
        _p("Solvane", "MID", "Taliyah", "Syndra", "Hwei", "Ahri"),
        _p("Glimmerjack", "BOTTOM", "Kai'Sa", "Varus", "Ezreal", "Xayah"),
        _p("Wrenfield", "SUPPORT", "Rell", "Rakan", "Alistar", "Renata Glasc"),
    )),
    DemoTeam("Ironroot", "IRN", 0.35, 0.40, 0.40, "TOP", ("Sion", "Ornn"), (
        _p("Bastionel", "TOP", "Sion", "Ornn", "Shen", "Malphite"),
        _p("Rootwarden", "JUNGLE", "Trundle", "Volibear", "Zac", "Sejuani"),
        _p("Ferrocane", "MID", "Galio", "Twisted Fate", "Lissandra", "Annie"),
        _p("Anvilsong", "BOTTOM", "Ashe", "Sivir", "Caitlyn", "Jhin"),
        _p("Gritwhistle", "SUPPORT", "Braum", "Taric", "Alistar", "Thresh"),
    )),
    DemoTeam("Nightjar Collective", "NJC", 0.55, 0.50, 0.85, "JUNGLE", ("Nidalee", "Kindred"), (
        _p("Duskwing", "TOP", "Gnar", "Kennen", "Jayce", "Rumble"),
        _p("Nocturnel", "JUNGLE", "Nidalee", "Kindred", "Graves", "Lillia", "Nocturne"),
        _p("Umbrafen", "MID", "Corki", "Ryze", "Yone", "Vex"),
        _p("Starlace", "BOTTOM", "Ezreal", "Zeri", "Varus", "Kalista"),
        _p("Velvetmoth", "SUPPORT", "Karma", "Nami", "Seraphine", "Bard"),
    )),
    DemoTeam("Pale Meridian", "PMD", 0.50, 0.55, 0.50, "MID", ("Ahri", "Syndra"), (
        _p("Meridane", "TOP", "Camille", "Fiora", "Irelia", "Riven"),
        _p("Palewright", "JUNGLE", "Jarvan IV", "Diana", "Hecarim", "Rek'Sai"),
        _p("Zenithal", "MID", "Ahri", "Syndra", "Mel", "Zoe"),
        _p("Horizonne", "BOTTOM", "Jhin", "Miss Fortune", "Ashe", "Caitlyn"),
        _p("Calmtide", "SUPPORT", "Thresh", "Bard", "Senna", "Zilean"),
    )),
    DemoTeam("Quartz Engine", "QZE", 0.70, 0.35, 0.45, "TOP", ("Jayce", "Rumble"), (
        _p("Prismcrank", "TOP", "Jayce", "Rumble", "Kled", "Gragas"),
        _p("Gearholt", "JUNGLE", "Elise", "Rengar", "Kha'Zix", "Talon"),
        _p("Quartzel", "MID", "Akali", "Yasuo", "Sylas", "Anivia"),
        _p("Voltaric", "BOTTOM", "Lucian", "Tristana", "Samira", "Nilah"),
        _p("Cogsworthy", "SUPPORT", "Blitzcrank", "Pyke", "Leona", "Neeko"),
    )),
    DemoTeam("Tidebreak", "TDB", 0.40, 0.60, 0.50, "BOTTOM", ("Jinx", "Aphelios"), (
        _p("Surgemont", "TOP", "Mordekaiser", "Urgot", "Darius", "Sett"),
        _p("Kelpward", "JUNGLE", "Bel'Veth", "Kindred", "Wukong", "Maokai"),
        _p("Riptallow", "MID", "Viktor", "Cassiopeia", "Hwei", "Aurora"),
        _p("Saltmarrow", "BOTTOM", "Jinx", "Aphelios", "Smolder", "Vayne"),
        _p("Brackenmere", "SUPPORT", "Lulu", "Yuumi", "Milio", "Soraka"),
    )),
)  # fmt: skip


def _validate() -> None:
    names = [p.handle for t in TEAMS for p in t.players]
    assert len(names) == len(set(names)), "duplicate player handles"
    for t in TEAMS:
        assert sorted(p.role for p in t.players) == sorted(CHAMPION_POOLS), t.name
        for p in t.players:
            for c in p.signature:
                assert c in CHAMPION_POOLS[p.role], f"{c} not in {p.role} pool"
        fp_player = next(p for p in t.players if p.role == t.first_pick_role)
        for c in t.first_pick_favourites:
            assert c in fp_player.signature, f"{t.name} favourite {c} not in {fp_player.handle} signature"
    for role, pool in CHAMPION_POOLS.items():
        assert len(pool) == len(set(pool)), role


_validate()
