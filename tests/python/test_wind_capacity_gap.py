from pathlib import Path


def test_wind_history_accounts_for_project_dates():
    blog = Path(__file__).resolve().parents[2] / "content/blog"
    page = (blog / "how-wind-got-here-from-west-texas-to-the-open-sea.html").read_text(encoding="utf-8")
    # us_wind_capacity_gap_by_year.csv: 2020–23 fall below 1%, 2001 and 2005
    # retain 1.42% and 1.08%, and 2000 has no later-dated projects.
    assert "Seven years differ by more than 1%. Project dates explain four to within 1%." in page
    assert "Two are partly explained and one remains unexplained." in page
