"""Source and reporting periods used in the offshore articles."""

from pathlib import Path

BLOG = Path(__file__).resolve().parents[2] / "content" / "blog"
INJURY = (BLOG / "us-offshore-injury-rates-and-causes-2013-to-2024.html").read_text(encoding="utf-8")


def test_selected_years_allow_earlier_bsee_records():
    assert "summary-tables-2014.pdf" in INJURY
    assert "88,938,597" in INJURY  # BSEE 2004 hours, page 2
    assert "1999 for the DART rate, 2007 for work hours" in INJURY
    assert "no total hours before 2007" not in INJURY
    assert "No total hours are published before 2007" not in INJURY
    assert "where its public source starts" not in INJURY
    assert "first year its public source supports" not in INJURY


def test_incident_rule_and_annual_filing_have_separate_start_dates():
    assert "17 July 2006" in INJURY
    assert "2010-25665.htm" in INJURY
    assert "in force for all series" not in INJURY


def test_summer_median_waits_are_positive():
    weather = (BLOG / "wait-on-weather-wave-persistence-monthly-windows.html").read_text(encoding="utf-8")
    # Pinned replay, without_2010_starts.start_month, July through September.
    assert f"{206 / 465:.1%} of July start dates wait no time" in weather
    assert "2 hours in July and 1 hour in both August and September" in weather
    assert "most start dates go at once" not in weather
