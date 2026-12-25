"""20 December 2026 update. Independent checks from the 20 December campus register, section 3b."""

import json
import re

from articles import ai_data_center_campus_figures as figures
from articles import ai_data_center_infographics as graphics

CAMPUSES = json.loads(figures.CAMPUSES.read_text(encoding="utf-8"))
INPUTS = json.loads(graphics.INPUTS.read_text(encoding="utf-8"))


def test_stated_load_and_mixed_capacity_have_different_denominators():
    # December's 27,682 MW plus NV1, S7, Visakhapatnam, Keystone and Batam.
    it = [c for c in CAMPUSES if c["basis"] == "IT"]
    assert len(it) == 27
    assert figures.total(it) == 27682 + 224 + 550 + 1000 + 3000 + 360
    assert sum(bool(c["mw"]) for c in CAMPUSES) == 85
    assert figures.total(CAMPUSES) == 149771 - 250 + 40 + 1000 + 100 + 612.93
    assert figures.total(CAMPUSES, "under_construction") == 29829 - 210 + 1000 + 360
    assert figures.total(CAMPUSES, "pre_fid") == 87110 - 360
    assert figures.total(CAMPUSES, "sanctioned") == 19904 + 612.93
    assert figures.total(CAMPUSES, "paused") == 1932 + 100


def test_announced_costs_follow_the_ranked_source_rows():
    # Rows 5, 21 and 75 in worldenergydata 2d20e15c. The middle of 19 is
    # Saline, of seven IT disclosures it is Google. Quartiles straddle
    # ranks 5/6 and 14/15 (Google and Vantage Lighthouse).
    ranked = sorted((c for c in CAMPUSES if "cost_label" in c), key=lambda c: c["usd_mm_per_mw"])
    assert len(ranked) == 19
    assert ranked[9]["id"] == "stargate_saline_mi"
    assert ranked[17]["id"] == "coreweave_kenilworth_nj"
    assert ranked[17]["usd_mm_per_mw"] == 1760 / 40
    it = [c for c in ranked if c["basis"] == "IT"]
    assert len(it) == 7
    assert it[3]["id"] == "google_visakhapatnam_ai_hub"
    assert INPUTS["reference_class_it"]["median"] == 15000 / 1000
    rc = INPUTS["reference_class"]
    assert rc["p25"] == (50000 / 5000 + 10000 / 1000) / 2
    assert rc["median"] == round(16000 / 1383, 2)
    assert rc["p75"] == round((15000 / 1000 + 15000 / 902) / 2, 2)
    assert INPUTS["reference_class_total_usd_bn"] == {"low": 30, "central": 41.6, "high": 55.8}


def test_campus_figures_and_ranked_tables_are_reproducible():
    for page, ident, draw in (
        (figures.PART_4, "fig-map", figures.draw_map),
        (figures.PART_4, "fig-who", figures.draw_who),
        (figures.PART_5, "fig-rc", figures.draw_cost),
        (figures.APPENDIX_B, "fig-stage", figures.draw_stages),
    ):
        html = (figures.BLOG / page).read_text(encoding="utf-8")
        assert figures.figure(html, ident, lambda svg: draw(svg, CAMPUSES)) == html
    for page, table in ((figures.APPENDIX_A, figures.cost_rows), (figures.APPENDIX_B, figures.campus_rows)):
        assert table(CAMPUSES) in (figures.BLOG / page).read_text(encoding="utf-8")
    for part in (1, 4, 5):
        svg = (graphics.SVG_DIR / f"part-{part}.svg").read_text(encoding="utf-8")
        assert svg == graphics.BUILDERS[part](INPUTS) + "\n"
    # 151,273.93 MW rounds to 151 squares. Rounding the five groups
    # independently would incorrectly give 152. Exclude the legend.
    chart = graphics.part_4(INPUTS).split('>GW</text>')[0]
    assert len(re.findall(r'<rect [^>]*width="17\.0" height="17\.0"', chart)) == 151
