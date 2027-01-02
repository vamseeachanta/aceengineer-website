"""Capital timing and last output year of the BP Gulf scenarios (scripts/bp_gulf_scenarios.py)."""

import datetime as dt
import math

import pytest

from scripts.bp_gulf_scenarios import FIRST_YEAR, LAST_YEAR, capital_years, last_output_year


@pytest.mark.parametrize(
    ("first_oil", "expected"),
    [(2027, [2027, 2027, 2027]), (2028, [2027, 2027, 2027]), (2029, [2027, 2027, 2028]),
     (2030, [2027, 2028, 2029]), (2032, [2029, 2030, 2031]), (2056, [2053, 2054, 2055])],
)
def test_capital_falls_between_2027_and_first_oil(first_oil, expected):
    # Before the fix a 2029 start booked a third of its capital in 2056 (index -1).
    years = capital_years(first_oil)
    assert years == expected
    assert all(FIRST_YEAR <= y <= max(first_oil - 1, FIRST_YEAR) for y in years)


@pytest.mark.parametrize(
    "bad",
    [True, False, 2029.0, 2029.5, math.nan, math.inf, None, 2029 + 0j, "2029", "", dt.date(2029, 1, 1),
     dt.datetime(2029, 1, 1), dt.timedelta(days=2029), 2026, LAST_YEAR + 1, -1],
)
def test_capital_years_refuses_anything_but_a_year_in_range(bad):
    with pytest.raises(ValueError):
        capital_years(bad)


def test_last_output_year_is_the_last_masked_year():
    # The model produces in years[0] .. years[0] + life - 1 (mask arange(n) < life).
    assert last_output_year(2027, 18) == 2044
    assert last_output_year(2027, 1) == 2027


@pytest.mark.parametrize(
    ("first_year", "life"),
    [(2027, 0), (2027, -3), (True, 18), (2027, True), (2027, 18.0), (2027, math.nan), (None, 18), (2027, None),
     (2027, 18 + 0j), ("2027", 18), (2027, "18"), (dt.date(2027, 1, 1), 18), (2027, dt.timedelta(days=18))],
)
def test_last_output_year_refuses_bad_input(first_year, life):
    with pytest.raises(ValueError):
        last_output_year(first_year, life)


def test_numpy_inputs():
    np = pytest.importorskip("numpy")
    assert capital_years(np.int32(2029)) == [2027, 2027, 2028]
    assert capital_years(np.int64(2030)) == [2027, 2028, 2029]
    assert last_output_year(np.int64(2027), np.int32(18)) == 2044
    for bad in (np.bool_(True), np.timedelta64(2029, "D"), np.float64(2029.0), np.float64("nan"), np.ma.masked,
                np.datetime64("2029"), np.complex128(2029), np.str_("2029")):
        with pytest.raises(ValueError):
            capital_years(bad)
        with pytest.raises(ValueError):
            last_output_year(2027, bad)
