"""JSON import of `nexus.match-dataset/v1` documents."""

from __future__ import annotations

import json
from typing import Any

from pydantic import ValidationError

from ..models import SCHEMA_VERSION, Dataset, Match, QualityIssue
from .validation import external_id_of, issue, schema_issues

UNNAMED = Dataset(name="Unnamed dataset", demo=False)


def parse_json(content: str) -> tuple[Dataset, list[tuple[str, Any]], list[QualityIssue]]:
    """Returns (dataset, [(path, raw_match)], document-level issues).

    Raw matches are validated individually by the caller so one bad game does not reject the file.
    """
    try:
        doc = json.loads(content)
    except json.JSONDecodeError as e:
        return (
            UNNAMED,
            [],
            [issue("error", "invalid_json", f"not valid JSON: {e.msg} at line {e.lineno}", "")],
        )
    if not isinstance(doc, dict):
        return UNNAMED, [], [issue("error", "invalid_document", "top-level JSON value must be an object", "")]

    version = doc.get("schemaVersion")
    if version != SCHEMA_VERSION:
        return (
            UNNAMED,
            [],
            [
                issue(
                    "error",
                    "unsupported_schema_version",
                    f"schemaVersion must be '{SCHEMA_VERSION}', got {version!r}",
                    "schemaVersion",
                )
            ],
        )

    issues: list[QualityIssue] = []
    raw_dataset = doc.get("dataset")
    if raw_dataset is None:
        dataset = UNNAMED
        issues.append(
            issue(
                "warning", "missing_dataset_metadata", "no dataset metadata; treated as non-demo", "dataset"
            )
        )
    else:
        try:
            dataset = Dataset.model_validate(raw_dataset)
        except ValidationError as e:
            return UNNAMED, [], schema_issues(e, "dataset", None)

    raw_matches = doc.get("matches")
    if not isinstance(raw_matches, list):
        issues.append(issue("error", "invalid_matches", "'matches' must be an array", "matches"))
        return dataset, [], issues
    return dataset, [(f"matches[{i}]", m) for i, m in enumerate(raw_matches)], issues


def validate_raw_match(raw: Any, path: str) -> tuple[Match | None, list[QualityIssue]]:
    try:
        return Match.model_validate(raw), []
    except ValidationError as e:
        return None, schema_issues(e, path, external_id_of(raw))
