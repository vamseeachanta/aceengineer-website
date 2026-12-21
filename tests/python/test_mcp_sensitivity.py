"""Hand-worked sweeps for the website's digitalmodel CSV importer."""

import json

import pytest

from scripts.mcp.build_sensitivity import CLASS_DRIVERS, OUTPUT, class_driver, read_sweep


def sample():
    # Baseline 100, so each change in units is also the percent change.
    rows = ["case,input,metric,input_change_pct,result_change_pct"]
    for case, field, slope in [
        ("first", "x", 1),
        ("first", "y", -1),
        ("first", "z", 2),
        ("second", "x", 3),
    ]:
        for step in (10, 1, 2, 3, 4, -1, -2, -3, -4, -10):
            # x and y tie at an interior point. z leads only at the endpoints.
            change = 25 if case == "first" and field != "z" and step == 2 else slope * step
            rows.append(f"{case},{field},Load (N),{step},{change}")
    return "\n".join(rows)


def test_rank_all_steps_per_case_keep_ties_and_order_endpoints():
    assert read_sweep(sample()) == {
        "metric": "Load",
        "cases": {
            "first": {"x": [-10, 10], "y": [10, -10]},
            "second": {"x": [-30, 30]},
        },
    }


@pytest.mark.parametrize("change", ["NaN", "inf", ""])
def test_bad_change_is_never_treated_as_zero(change):
    with pytest.raises(ValueError):
        read_sweep(sample().replace(",10,10\n", f",10,{change}\n"))


def test_missing_or_repeated_steps_cannot_change_the_winner_silently():
    table = sample()
    with pytest.raises(ValueError):
        read_sweep(table.rsplit("\n", 1)[0])
    with pytest.raises(ValueError):
        read_sweep(table + "\n" + table.splitlines()[1])


def test_changed_class_guidance_needs_review_even_if_the_tool_stays_in_class():
    assert class_driver("current_drag", "Speed enters quadratically.") == "current speed"
    with pytest.raises(ValueError, match="current_drag"):
        class_driver("current_drag", "Diameter scales force.")


def test_class_labels_in_the_bundle_match_the_reviewed_map_phrases():
    labels = {name: label for name, (_, label) in CLASS_DRIVERS.items()}
    assert json.loads(OUTPUT.read_text(encoding="utf-8"))["class_drivers"] == labels
