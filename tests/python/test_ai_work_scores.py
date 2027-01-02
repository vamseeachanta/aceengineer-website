"""Score, rating and verdict rules of scripts/articles/ai_work_build.py (AI and work article)."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "articles"))

import ai_work_build as B  # noqa: E402

DATA = json.loads((ROOT / "docs/research/2027-work-trends/official-data.json").read_text())


def test_missing_input_lowers_confidence_not_the_score():
    weights = {"a": 0.5, "b": 0.5}
    full, conf_full = B.score({"a": 80.0, "b": 40.0}, {}, weights)
    part, conf_part = B.score({"a": 80.0, "b": None}, {}, weights)
    assert (full, conf_full) == (60.0, 100)
    # The missing input is not read as zero: the score uses the input present.
    assert (part, conf_part) == (80.0, 50)


def test_proxy_counts_half_in_confidence():
    value, conf = B.score({"a": 10.0, "b": 30.0}, {"b": 0.5}, {"a": 0.5, "b": 0.5})
    assert (value, conf) == (20.0, 75)


def test_minmax_scales_and_inverts_and_keeps_missing():
    assert B.minmax({"x": 1, "y": 3, "z": None}) == {"x": 0.0, "y": 100.0, "z": None}
    assert B.minmax({"x": -10, "y": 0}, invert=True) == {"x": 100.0, "y": 0.0}


def test_rating_tiers():
    r = B.rate({"official": "private", "funder": "sells AI", "n": 58, "data_end": "2026-06"})
    assert (r["official"], r["sample"], r["recency"], r["funder"]) == (0.25, 0.2, 0.7, 0.3)
    r = B.rate({"official": "official statistics", "funder": "public agency", "n": None, "data_end": "2026-11"})
    assert (r["sample"], r["recency"]) == (0.5, 1.0)


def test_verdict_excludes_anthropic_unless_asked():
    one = {"official": 1, "sample": 1, "recency": 1, "funder": 1}
    items = [{"source": "Anthropic", "stance": 1, "rating": one}, {"source": "BTOS", "stance": -1, "rating": one}]
    w = B.RULES["weights"]["Equal"]
    assert B.verdict(items, w) == (-1.0, "Not supported")
    assert B.verdict(items, w, include_anthropic=True) == (0.0, "Cannot be told")


def test_data_file_covers_all_sectors_and_ranks_them():
    assert len(DATA["sectors"]) == 11
    ranks = sorted(s["rank"] for s in DATA["sectors"])
    assert ranks == list(range(1, 12))
    combined = [s["combined"] for s in sorted(DATA["sectors"], key=lambda s: s["rank"])]
    assert combined == sorted(combined, reverse=True)
    for s in DATA["sectors"]:
        assert len(s["history"]) == 20
        assert 0 <= s["strength"] <= 100 and 0 <= s["speed"] <= 100
