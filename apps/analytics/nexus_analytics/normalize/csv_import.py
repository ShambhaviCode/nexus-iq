"""CSV import (`nexus.match-rows/v1`): one row per player-game plus one TEAM row per team-game.

Every column is read with an explicit `string` dtype and converted per cell, so a bad value
produces a precise issue (row + column) instead of failing the whole file, and values like patch
"26.10" are never coerced to floats.

Optional extension: a first line `# dataset: {"name": "...", "demo": true, "source": "..."}`
labels the file (e.g. demo fixtures). Without it the dataset is named "CSV import" and demo=false.
"""

from __future__ import annotations

import io
import json
from collections import OrderedDict
from typing import Any

import pandas as pd
from pydantic import ValidationError

from ..models import Dataset, QualityIssue
from .validation import issue

STRING_COLUMNS = [
    "gameId", "tournament", "season", "region", "seriesId", "seriesFormat", "patch", "playedAt",
    "side", "team", "teamShort", "won", "role", "player", "champion",
    "firstBlood", "firstTower", "firstDragon", "firstHerald", "firstBaron",
    "ban1", "ban2", "ban3", "ban4", "ban5",
]  # fmt: skip
INT_COLUMNS = [
    "gameNumber", "durationSeconds", "kills", "deaths", "assists", "cs", "gold", "damageToChampions",
    "visionScore", "csAt10", "goldAt10", "towers", "inhibitors", "dragons", "heralds", "voidGrubs",
    "barons", "elders", "teamGoldAt10", "teamGoldAt15", "teamGoldAt20",
]  # fmt: skip
ALL_COLUMNS = STRING_COLUMNS + INT_COLUMNS
REQUIRED_COLUMNS = [
    "gameId",
    "tournament",
    "patch",
    "playedAt",
    "durationSeconds",
    "side",
    "team",
    "won",
    "role",
]
GAME_FIELDS = [
    "tournament", "season", "region", "seriesId", "seriesFormat", "gameNumber", "patch", "playedAt",
    "durationSeconds",
]  # fmt: skip
TEAM_STAT_COLUMNS = {
    "towers": "towers", "inhibitors": "inhibitors", "dragons": "dragons", "heralds": "heralds",
    "voidGrubs": "voidGrubs", "barons": "barons", "elders": "elders",
    "teamGoldAt10": "goldAt10", "teamGoldAt15": "goldAt15", "teamGoldAt20": "goldAt20",
}  # fmt: skip
FIRST_FLAGS = ["firstBlood", "firstTower", "firstDragon", "firstHerald", "firstBaron"]
PLAYER_INT = [
    "kills",
    "deaths",
    "assists",
    "cs",
    "gold",
    "damageToChampions",
    "visionScore",
    "csAt10",
    "goldAt10",
]
TRUE = {"true", "1", "yes", "y", "t"}
FALSE = {"false", "0", "no", "n", "f"}
DEFAULT_DATASET = Dataset(name="CSV import", demo=False)


class _RowError(Exception):
    pass


def _read_metadata(content: str) -> tuple[Dataset, str, int, list[QualityIssue]]:
    """Strips an optional `# dataset:` first line. Returns (dataset, csv_text, lines_skipped, issues)."""
    first, sep, rest = content.partition("\n")
    if not first.lstrip().startswith("#"):
        return DEFAULT_DATASET, content, 0, []
    body = first.lstrip()[1:].strip()
    if not body.lower().startswith("dataset:"):
        return DEFAULT_DATASET, rest if sep else "", 1, []
    try:
        return Dataset.model_validate(json.loads(body.split(":", 1)[1])), rest, 1, []
    except (json.JSONDecodeError, ValidationError) as e:
        return (
            DEFAULT_DATASET,
            rest,
            1,
            [issue("warning", "invalid_dataset_metadata", f"ignored malformed dataset line: {e}", "line 1")],
        )


def parse_csv(content: str) -> tuple[Dataset, list[tuple[str, Any]], list[QualityIssue]]:
    dataset, text, skipped, issues = _read_metadata(content)
    try:
        df = pd.read_csv(
            io.StringIO(text),
            dtype=dict.fromkeys(ALL_COLUMNS, "string"),
            keep_default_na=False,
            na_values=[""],
            skipinitialspace=True,
        )
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as e:
        return dataset, [], [*issues, issue("error", "invalid_csv", f"could not parse CSV: {e}", "")]

    df.columns = [str(c).strip() for c in df.columns]
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        return (
            dataset,
            [],
            [*issues, issue("error", "csv_missing_columns", f"missing columns: {missing}", "header")],
        )
    unknown = [c for c in df.columns if c not in ALL_COLUMNS]
    if unknown:
        issues.append(
            issue("warning", "csv_unknown_columns", f"ignored unknown columns: {unknown}", "header")
        )
    for c in ALL_COLUMNS:
        if c not in df.columns:
            df[c] = pd.Series([pd.NA] * len(df), dtype="string")
    df = df[ALL_COLUMNS].astype("string")
    # CSV line number of each data row (header is line skipped+1).
    df["_line"] = range(skipped + 2, skipped + 2 + len(df))

    games: OrderedDict[str, list[dict[str, Any]]] = OrderedDict()
    for row in df.to_dict(orient="records"):
        gid = row["gameId"]
        if gid is pd.NA or not str(gid).strip():
            issues.append(
                issue("error", "missing_game_id", "row without gameId ignored", f"line {row['_line']}")
            )
            continue
        games.setdefault(str(gid).strip(), []).append(row)

    raw_matches: list[tuple[str, Any]] = []
    for gid, rows in games.items():
        path = f"games[{gid}]"
        try:
            raw_matches.append((path, _build_match(gid, rows)))
        except _RowError as e:
            issues.append(issue("error", "invalid_csv_value", str(e), path, gid))
    return dataset, raw_matches, issues


def _s(row: dict[str, Any], col: str) -> str | None:
    v = row.get(col)
    if v is None or v is pd.NA:
        return None
    v = str(v).strip()
    return v or None


def _int(row: dict[str, Any], col: str) -> int | None:
    v = _s(row, col)
    if v is None:
        return None
    try:
        f = float(v)
    except ValueError:
        raise _RowError(f"line {row['_line']}: column {col} must be an integer, got {v!r}") from None
    if not f.is_integer():
        raise _RowError(f"line {row['_line']}: column {col} must be an integer, got {v!r}")
    return int(f)


def _bool(row: dict[str, Any], col: str) -> bool | None:
    v = _s(row, col)
    if v is None:
        return None
    lv = v.lower()
    if lv in TRUE:
        return True
    if lv in FALSE:
        return False
    raise _RowError(f"line {row['_line']}: column {col} must be true/false, got {v!r}")


def _build_match(gid: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    first = rows[0]
    for col in GAME_FIELDS:
        values = {_s(r, col) for r in rows}
        if len(values) > 1:
            raise _RowError(f"column {col} differs between rows of game {gid}: {sorted(map(str, values))}")

    team_rows = {(_s(r, "side") or "").upper(): r for r in rows if (_s(r, "role") or "").upper() == "TEAM"}
    player_rows = [r for r in rows if (_s(r, "role") or "").upper() != "TEAM"]
    teams = []
    for side in ("BLUE", "RED"):
        tr = team_rows.get(side)
        if tr is None:
            raise _RowError(f"game {gid} has no TEAM row for side {side}")
        players = []
        for pr in player_rows:
            if (_s(pr, "side") or "").upper() != side:
                continue
            if _s(pr, "team") != _s(tr, "team"):
                raise _RowError(f"line {pr['_line']}: player team {_s(pr, 'team')!r} differs from TEAM row")
            p: dict[str, Any] = {
                "handle": _s(pr, "player"),
                "role": (_s(pr, "role") or "").upper(),
                "champion": _s(pr, "champion"),
            }
            for col in PLAYER_INT:
                p[col] = _int(pr, col)
            players.append(p)
        stats: dict[str, Any] = {dst: _int(tr, src) for src, dst in TEAM_STAT_COLUMNS.items()}
        for flag in FIRST_FLAGS:
            stats[flag] = _bool(tr, flag)
        bans = [b for b in (_s(tr, f"ban{i}") for i in range(1, 6)) if b]
        teams.append(
            {
                "side": side,
                "name": _s(tr, "team"),
                "shortName": _s(tr, "teamShort"),
                "won": _bool(tr, "won"),
                "stats": stats,
                "players": players,
                "bans": bans or None,
            }
        )

    series_id = _s(first, "seriesId")
    return {
        "externalId": gid,
        "tournament": {
            "name": _s(first, "tournament"),
            "season": _s(first, "season"),
            "region": _s(first, "region"),
        },
        "series": (
            {
                "externalId": series_id,
                "format": _s(first, "seriesFormat"),
                "gameNumber": _int(first, "gameNumber"),
            }
            if series_id
            else None
        ),
        "patch": _s(first, "patch"),
        "playedAt": _s(first, "playedAt"),
        "durationSeconds": _int(first, "durationSeconds"),
        "teams": teams,
        "draft": None,
        "goldTimeline": None,
        "events": None,
    }


def to_csv(matches: list[Any], dataset: Dataset | None = None) -> str:
    """Serialises canonical matches to the CSV contract (draft order/timelines/events are dropped)."""
    out_rows: list[dict[str, Any]] = []
    for m in matches:
        base = {
            "gameId": m.external_id,
            "tournament": m.tournament.name,
            "season": m.tournament.season,
            "region": m.tournament.region,
            "seriesId": m.series.external_id if m.series else None,
            "seriesFormat": m.series.format if m.series else None,
            "gameNumber": m.series.game_number if m.series else None,
            "patch": m.patch,
            "playedAt": m.played_at.isoformat().replace("+00:00", "Z"),
            "durationSeconds": m.duration_seconds,
        }
        for t in m.teams:
            bans = t.bans or (
                [a.champion for a in m.draft if a.action == "BAN" and a.side == t.side] if m.draft else []
            )
            team_row = {
                **base,
                "side": t.side,
                "team": t.name,
                "teamShort": t.short_name,
                "won": t.won,
                "role": "TEAM",
            }
            for src, dst in TEAM_STAT_COLUMNS.items():
                team_row[src] = getattr(t.stats, _snake(dst))
            for flag in FIRST_FLAGS:
                team_row[flag] = getattr(t.stats, _snake(flag))
            for i, b in enumerate(bans[:5], start=1):
                team_row[f"ban{i}"] = b
            out_rows.append(team_row)
            for p in t.players:
                row = {**base, "side": t.side, "team": t.name, "teamShort": t.short_name, "won": t.won}
                row.update({"role": p.role, "player": p.handle, "champion": p.champion})
                for col in PLAYER_INT:
                    row[col] = getattr(p, _snake(col))
                out_rows.append(row)
    frame = pd.DataFrame(out_rows, columns=ALL_COLUMNS)
    for col in INT_COLUMNS:
        frame[col] = frame[col].astype("Int64")
    for col in ["won", *FIRST_FLAGS]:
        # pandas stores missing values as NaN/NA here; both must stay empty, never "true".
        frame[col] = frame[col].map(lambda v: None if pd.isna(v) else ("true" if v else "false"))
    text = frame.to_csv(index=False, lineterminator="\n")
    if dataset is not None:
        meta = dataset.model_dump(mode="json", by_alias=True, exclude_none=True)
        text = f"# dataset: {json.dumps(meta)}\n{text}"
    return text


def _snake(name: str) -> str:
    out = []
    for ch in name:
        out.append(f"_{ch.lower()}" if ch.isupper() else ch)
    return "".join(out)
