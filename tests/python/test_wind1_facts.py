"""Check the wind series against the source facts and the regenerated figures."""

import csv
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SLUG = "offshore-wind-farms-what-goes-in-cost-and-limits"
BLOG = ROOT / "content/blog"
ASSETS = ROOT / "assets/articles" / SLUG
FIGURES = ASSETS / "infographics"
SCRIPTS = ROOT / "scripts/articles"
LEAD = (BLOG / f"{SLUG}.html").read_text(encoding="utf-8")
HISTORY = (BLOG / SLUG / "history-land-deals-and-drivers.html").read_text(encoding="utf-8")


def event(date):
    with (ASSETS / "data/offshore_wind_policy_events.csv").open(encoding="utf-8") as stream:
        return next(row for row in csv.DictReader(stream) if row["date"] == date)


def test_ar7_fixed_bottom_capacity():
    # DESNZ AR7 results exclude the 100 and 92.5 MW floating awards from this subtotal.
    headline = event("2026-01-14")["figure_headline"]
    assert "8.2 GW of fixed-bottom wind" in headline
    for chart in (LEAD, (FIGURES / "offshore-wind-policy-timeline.svg").read_text(encoding="utf-8")):
        assert chart.count(headline) == 2  # visible label and accessible description
    limits = (BLOG / "why-offshore-wind-projects-stalled-and-what-limits-them.html").read_text(encoding="utf-8")
    assert "8,245 MW of fixed-bottom wind" in limits


def test_project_subsidies_are_optional(monkeypatch):
    # Hollandse Kust Zuid opened without a project subsidy in 2023.
    monkeypatch.syspath_prepend(str(SCRIPTS))
    import wind1_infographics as info

    texas = (BLOG / "how-wind-got-here-from-west-texas-to-the-open-sea.html").read_text(encoding="utf-8")
    for part, page, canvas in [("1a", LEAD, info.part_1a()), ("1b", texas, info.part_1b())]:
        assert "A subsidy can" in page.split('<figure')[0]
        assert "A subsidy can" in canvas.desc
        assert canvas.svg(False).strip() in page
        assert canvas.svg(True) == (FIGURES / f"offshore-wind-part-{part}.svg").read_text(encoding="utf-8")
    assert "A subsidy can" in HISTORY


def test_cape_wind_relinquishment():
    lease = event("2010-11-01")["event"]
    assert "announced" in lease and "December 2017" in lease
    assert "relinquished the lease on 10 May 2018" in lease
    assert HISTORY.count("relinquished the lease on 10 May 2018") == 2
    rows = subprocess.check_output([sys.executable, SCRIPTS / "wind1_policy_table.py"], encoding="utf-8")
    assert rows.strip() in HISTORY


def test_horns_rev_measured_reference(tmp_path):
    subprocess.run([sys.executable, SCRIPTS / "wind1_bottom_up_figures.py", tmp_path], check=True)
    chart = (tmp_path / "figure-2.svg.html").read_text(encoding="utf-8").strip()
    assert "WT07" in chart and "Measured, UpWind WP8: 1.008," in chart
    page = BLOG / "building-an-offshore-wind-farm-model-from-the-bottom-up.html"
    assert chart in page.read_text(encoding="utf-8")


def test_wave_inputs_are_assumptions():
    appendix = (BLOG / SLUG / "bottom-up-model-method-and-results.html").read_text(encoding="utf-8")
    wave = appendix.split("<strong>Wave load.</strong>")[1].split("</li>")[0]
    assert "assumes a maximum wave height of 1.86" in wave
    assert "assumed drag and inertia coefficients of 1.0 and 2.0" in wave
