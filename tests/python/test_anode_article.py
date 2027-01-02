"""Check the published jacket sizing decision and its downloadable trace."""

import re
from base64 import b64decode
from math import ceil
from pathlib import Path

import pytest

CONTENT = Path(__file__).resolve().parents[2] / "content"
ARTICLE = (CONTENT / "blog/anode-design-for-offshore-assets.html").read_text(encoding="utf-8")
NEWSLETTER = (CONTENT / "newsletter/issue-002-energy-street/index.html").read_text(encoding="utf-8")

# published_jacket_84m.yml at digitalmodel 383a183, final demand and output in A.
FINAL_COUNT = ceil(1892.052 / 3.183997)


def test_sizing_method_uses_governing_jacket_count():
    section = ARTICLE.split('<h3 id="sizing">')[1].split("</ul>")[0]
    assert f"84.1 m jacket, final current governs at {FINAL_COUNT} anodes" in section


def test_download_matches_jacket_and_other_asset_counts():
    encoded = re.search(r'anode-lifetime-mass-trace\.txt" href="data:[^"]+;base64,([^"]+)', ARTICLE)
    assert encoded is not None
    trace = b64decode(encoded[1]).decode("utf-8")
    assert f"The jackets require {FINAL_COUNT} and 424 anodes" in trace
    assert "Final current governs the larger jacket" in trace
    assert "other four counts range from 25 to 50" in trace


@pytest.mark.parametrize("page, marker", [
    (ARTICLE, "19 Dec 2026."),
    (ARTICLE, 'id="sizes"'),
    (ARTICLE, "<strong>Structure count."),
    (NEWSLETTER, "Table 1 - Anodes required"),
], ids=["history", "figure", "method", "newsletter"])
def test_depleted_geometry_is_an_assumption(page, marker):
    passage = page.split(marker, 1)[1].split("\n", 1)[0]
    assert re.search(r"assumes|assumed", passage)
    assert "independent verification" in passage.lower() and "pending" in passage
    assert "B401 (2010)" in passage and "7.9." in passage
