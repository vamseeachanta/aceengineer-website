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


def test_market_value_industry_goes_to_majority_sector_and_stays_out_of_the_score():
    import copy
    import ai_work_market as M

    industries = {"Retail (General)": {"firms": 23, "market_cap_musd": 3969000.0},
                  "Tobacco": {"firms": 10, "market_cap_musd": 350000.0},
                  "Total Market": {"firms": 33, "market_cap_musd": 4319000.0}}
    counts = {"Retail (General)": {"Consumer Discretionary": 16, "Consumer Staples": 7}, "Tobacco": {"Consumer Staples": 10}}
    got = {m["industry"]: m for m in M.map_industries(industries, counts)}
    assert got["Retail (General)"]["sector"] == "Consumer discretionary"
    assert got["Retail (General)"]["split"] == {"Consumer discretionary": 16, "Consumer staples": 7}
    assert got["Tobacco"]["sector"] == "Consumer staples" and got["Tobacco"]["split"] is None
    assert "Total Market" not in got

    data = copy.deepcopy(DATA)
    mv = dict(DATA["market_value"], values={s["name"]: 1000.0 + i for i, s in enumerate(DATA["sectors"])})
    out = M.apply(data, mv)
    for before, after in zip(DATA["sectors"], out["sectors"]):
        assert (after["strength"], after["speed"], after["rank"]) == (before["strength"], before["speed"], before["rank"])
        assert "market_value" not in after["missing"]


CLAIMS = {c["id"]: c for c in DATA["claims"]}


def test_sector_pay_data_cannot_test_the_pay_claim():
    # Anthropic compares occupations by exposure; CES pay is by industry, so it takes stance 0,
    # as national unemployment does, and no 2-point pay rule is applied.
    ces = [i for i in CLAIMS["pay"]["items"] if i["source"] == "CES"]
    assert len(ces) == 1 and ces[0]["stance"] == 0
    end = tuple(map(int, ces[0]["data_end"].split("-")))
    assert ces[0]["text"] == B.pay_row_text(DATA["totals"]["private_pay_change"], end)
    assert CLAIMS["pay"]["verdicts"]["Base"] == [0.0, "Cannot be told"]
    assert "pay_similar_points" not in B.RULES and "pay_similar_points" not in DATA["rules"]


def test_btos_staff_questions_name_ai_using_firms():
    # BTOS V5 instrument: "Show 26-27 if Yes to 24", so the headcount and new-hire
    # questions (National.xlsx questions 9 and 10) go only to firms that use AI.
    for cid in ("assist", "hire_less"):
        btos = [i for i in CLAIMS[cid]["items"] if i["source"] == "BTOS"][0]
        assert "AI-using firms" in btos["text"], cid


def test_stored_verdicts_follow_the_items():
    for c in DATA["claims"]:
        for name, w in B.RULES["weights"].items():
            assert tuple(c["verdicts"][name]) == B.verdict(c["items"], w), (c["id"], name)
        assert tuple(c["verdicts"]["Base, Anthropic counted"]) == B.verdict(c["items"], B.RULES["weights"]["Base"], include_anthropic=True)


def test_pay_row_text_and_refused_inputs():
    import datetime
    import pytest

    assert B.pay_row_text(16.42, (2026, 11)).startswith("Private hourly pay +16.4% from the 2022 average to the 12 months to Nov 2026.")
    assert B.pay_row_text(-3, (2027, 1)).startswith("Private hourly pay -3.0%")
    for v in [float("nan"), float("inf"), None, True, datetime.timedelta(days=1), datetime.datetime(2026, 1, 1), 1 + 2j, "16.4"]:
        with pytest.raises(ValueError):
            B.pay_row_text(v, (2026, 11))
    for e in [(2026, 13), (2026, 0), (2026,), "2026-11", (2026.0, 11), (True, 11), None, (2026, float("nan"))]:
        with pytest.raises(ValueError):
            B.pay_row_text(16.4, e)


def test_pay_row_text_refuses_numpy_scalars():
    import pytest
    np = pytest.importorskip("numpy")  # the CI environment has no NumPy; run locally with it installed
    for v in [np.bool_(True), np.int32(5), np.float64(1.0), np.timedelta64(1, "D"), np.ma.masked]:
        with pytest.raises(ValueError):
            B.pay_row_text(v, (2026, 11))
    with pytest.raises(ValueError):
        B.pay_row_text(16.4, (np.int32(2026), 11))
