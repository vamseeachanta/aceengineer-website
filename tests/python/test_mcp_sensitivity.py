"""Hand-worked sweeps for the website's digitalmodel CSV importer."""

import pytest

from scripts.mcp.build_sensitivity import read_sweep, refused_inputs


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


def test_refused_input_is_left_out_before_ranking():
    # x and y tie in "first"; refusing both leaves z, which leads at 20 units.
    assert read_sweep(sample(), refused={("first", "x"), ("first", "y")})["cases"] == {
        "first": {"z": [-20, 20]},
        "second": {"x": [-30, 30]},
    }
    # Refusal is per case: refusing x in "first" does not touch "second".
    assert read_sweep(sample(), refused={("first", "x")})["cases"]["first"] == {"y": [10, -10]}


def test_a_case_with_every_input_refused_is_an_error_not_an_empty_line():
    with pytest.raises(ValueError, match="refuses every swept input"):
        read_sweep(sample(), refused={("second", "x")})


@pytest.mark.parametrize("value", ["nan", "inf", "-inf"])
def test_non_finite_swept_value_stops_the_build_before_node_runs(value):
    table = "case,input,input_value\nc,x," + value
    with pytest.raises(ValueError):
        refused_inputs("weather_window", {"c": {"x": 1}}, table)
