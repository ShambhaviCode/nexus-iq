"""Normalisation of imported files into canonical matches + data-quality issues."""

from __future__ import annotations

from ..models import Dataset, Match, NormalizeResponse, NormalizeSummary, QualityIssue
from .csv_import import parse_csv
from .json_import import parse_json, validate_raw_match
from .validation import has_error, issue, semantic_issues

__all__ = ["normalize"]


def normalize(fmt: str, content: str) -> NormalizeResponse:
    if fmt == "json":
        dataset, raw_matches, issues = parse_json(content)
    else:
        dataset, raw_matches, issues = parse_csv(content)

    accepted: list[Match] = []
    seen: set[str] = set()
    rejected = 0
    for path, raw in raw_matches:
        match, match_issues = validate_raw_match(raw, path)
        if match is not None:
            match_issues = semantic_issues(match, path)
            if match.external_id in seen:
                match_issues.append(
                    issue(
                        "error",
                        "duplicate_external_id",
                        f"externalId {match.external_id!r} already appeared earlier in this file",
                        path,
                        match.external_id,
                    )
                )
        issues.extend(match_issues)
        if match is None or has_error(match_issues):
            rejected += 1
            continue
        seen.add(match.external_id)
        accepted.append(match)

    return NormalizeResponse(
        dataset=dataset,
        matches=accepted,
        issues=issues,
        summary=_summary(dataset, len(raw_matches), len(accepted), rejected, issues),
    )


def _summary(
    dataset: Dataset, received: int, accepted: int, rejected: int, issues: list[QualityIssue]
) -> NormalizeSummary:
    return NormalizeSummary(
        received=received,
        accepted=accepted,
        rejected=rejected,
        errors=sum(1 for i in issues if i.severity == "error"),
        warnings=sum(1 for i in issues if i.severity == "warning"),
        infos=sum(1 for i in issues if i.severity == "info"),
        demo=dataset.demo,
    )
