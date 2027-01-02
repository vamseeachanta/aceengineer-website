"""January draft regression cases, worked from the source rows, before rounding."""

import csv
import re
import sys
from fractions import Fraction
from pathlib import Path
from xml.etree import ElementTree

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/articles"))
import wind1_costs as costs
import wind1_refresh as refresh


def test_construction_basis():
    # NREL slides 37 and 40. CPI-U annual means expressed in thousandths.
    factor = Fraction(313689, 304702)
    assert costs.FIXED == pytest.approx(float(4859 * factor))  # 5411 - 167 - 240 - 145
    assert costs.FLOATING == pytest.approx(float(6679 * factor))  # 7349 - 167 - 319 - 184
    # BVG total in GBP/MW, IRS 2024 mean of 783 GBP per 1000 USD.
    assert costs.UK == pytest.approx(3470000 / 783)
    assert costs.WORLD == 2852  # IRENA Table S1, offshore row, 2024 column


def test_reference_shares_and_rounding():
    # Slide 37 groups in chart order. The source rounds individual lines.
    # Foundation 764+25, electrical 251+243+227, soft 289+228+55+55.
    assert list(costs.GROUPS.values()) == [1770, 830, 789, 721, 123, 627]
    assert sum(costs.GROUPS.values()) == 4860
    assert costs.share(3280) == pytest.approx(328000 / 4859)
    assert costs.share(2340) == pytest.approx(234000 / 4859)
    assert sum(costs.ITEMS.values()) - 4859 == 1


def test_draft_and_full_case_are_distinct():
    lead = refresh.PAGES["1a"].read_text()
    assert "January 2027 draft" in lead
    assert "Continual improvement" in lead
    assert "5,002.3" in lead and "5,400" not in lead
    assert "5,411" in lead and "USD 117 per MWh" in lead
    assert "USD 366" in lead and "338.2" not in lead  # 5411 * .0676 = 365.7836
    for name in ("1e", "c"):
        text = refresh.PAGES[name].read_text()
        assert "4,447" in text and "5,411" in text and "2023" in text
        assert "29%" in text and "107" in text
    appendix = refresh.PAGES["b"].read_text()
    table = appendix.split('<table id="table-b2">')[1].split("</table>")[0]
    assert "4,431.7" in table and "2,852" in table
    assert table.count("not established") == 2
    assert "5,002.3" in table and "6,876.0" in table


def test_generated_files_and_source_lines():
    for path, expected in refresh.outputs().items():
        assert path.read_text() == expected, path.name
    with refresh.LEDGER.open() as stream:
        rows = list(csv.DictReader(stream))
    assert all(re.search(r"/blob/[0-9a-f]{40}/.+#L\d+", row[key])
               for row in rows for key in ("source_line", "factor_source_line"))
    assert all(row["method"] for row in rows)
    assert {row["item"] for row in rows if row["usd_2024_per_kw"] == "excluded"} >= {
        "Lease", "Construction financing", "Decommissioning"
    }
    for key in ("1a", "1c", "1e"):
        path = refresh.ASSETS / f"offshore-wind-part-{key}.svg"
        svg = ElementTree.parse(path).getroot()
        assert svg.find("{*}desc").text
        assert int.from_bytes(path.with_suffix(".png").read_bytes()[16:20], "big") == 1200


def test_component_labels_use_unrounded_amounts_and_published_denominator():
    # Slide 37 in descending order with the three excluded rows struck out.
    source = [1770, 830, 764, 289, 251, 243, 228, 227, 123, 55, 55, 25]
    page = refresh.PAGES["1c"].read_text()
    chart = page.split('<figure id="figure-3">')[1].split("</svg>")[0]
    labels = re.findall(r'<text [^>]+>([\d,.]+) \(([\d.]+)%\)</text>', chart)
    assert labels == [(f"{n * 313689 / 304702:,.1f}", f"{n * 100 / 4859:.1f}") for n in source]
    assert "Hardware takes 68%" in page and "USD 2,409.0 per kW, 48%" in page
    assert "USD 2,409.0 per kW, or 48%" in refresh.PAGES["c"].read_text()
    for word in ("Lease", "Construction financing", "Decommissioning"):
        assert f">{word}</text>" not in chart


def test_uk_cost_table_uses_independent_bvg_rows():
    # BVG cost table, in thousands of 2024 GBP/MW. Contingency is already included.
    amounts = [155, 780, 340, 94, 1200, 420, 270, 240, 76, 44, 36, 1100, 1000, 343, 3470, 426, 85]
    table = refresh.PAGES["b"].read_text().split('<table id="table-b1">')[1].split("</table>")[0]
    pairs = re.findall(r"<td>([\d,]+)</td><td>([\d,.]+)</td>", table)
    assert pairs == [(f"{v * 1000:,}", f"{v * 1000 / 783:,.1f}") for v in amounts]


def test_cost_pages_have_working_source_and_asset_links():
    for path in refresh.PAGES.values():
        html = path.read_text()
        assert "January 2027 draft" in html
        ids = re.findall(r'\bid="([^"]+)"', html)
        assert len(ids) == len(set(ids))
        for link in re.findall(r'<a href="([^"]+)"', html):
            if ":" in link or link.startswith("/"):
                continue
            name, _, fragment = link.partition("#")
            # Site build exposes content/ and assets/ at the same URL root.
            target = (path.parent / name).resolve() if name else path
            if target.is_relative_to(ROOT / "content/assets"):
                target = ROOT / target.relative_to(ROOT / "content")
            assert target.is_file(), (path, link)
            if fragment:
                assert f'id="{fragment}"' in target.read_text(), (path, link)
