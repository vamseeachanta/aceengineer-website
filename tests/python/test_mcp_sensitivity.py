"""Hand-worked sweeps for the website's digitalmodel CSV importer."""

import pytest

from scripts.mcp.build_sensitivity import read_sweep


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
