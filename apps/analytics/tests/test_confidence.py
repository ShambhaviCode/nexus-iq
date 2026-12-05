import pytest

from nexus_analytics.metrics.confidence import confidence_for


@pytest.mark.parametrize(
    ("n", "coverage", "expected"),
    [
        (10, 0.9, "high"),
        (50, 1.0, "high"),
        (9, 1.0, "medium"),
        (10, 0.89, "medium"),
        (5, 0.6, "medium"),
        (4, 1.0, "low"),
        (20, 0.59, "low"),
        (0, 0.0, "low"),
    ],
)
def test_rules(n, coverage, expected):
    assert confidence_for(n, coverage) == expected


def test_no_value_or_experimental_is_low():
    assert confidence_for(50, 1.0, has_value=False) == "low"
    assert confidence_for(50, 1.0, reliability="experimental") == "low"
