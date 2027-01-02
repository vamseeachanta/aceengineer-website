"""Regression checks for the published engineering examples."""

from pathlib import Path
from unittest.mock import MagicMock

import pytest


BLOG = Path(__file__).resolve().parents[2] / "content" / "blog"


def test_irr_selection_and_abandonment_examples():
    page = (BLOG / "npv-analysis-deepwater-field-development.html").read_text(encoding="utf-8")
    assert "sole IRR even if it is negative" in page
    assert "[-100, 90]</code> at −10%" in page
    assert "only nonnegative rate if exactly one exists" in page
    assert "[-100, 230, -132]</code> has IRRs of 10% and 20%" in page
    assert "[-100, 150, -60]</code> has no real IRR" in page
    assert "abandonment cost adds a second" not in page.lower()


def test_decline_rejects_undated_production_before_grouping():
    page = (BLOG / "gulf-of-mexico-production-data-access.html").read_text(encoding="utf-8")
    example = page[page.index("def fit_decline_curve("):].split("</div>")[0]
    namespace = {}
    exec(example, namespace)

    # Exercise the validation before pandas can drop the undated row.
    data = MagicMock()
    lease = data.__getitem__.return_value
    lease.__getitem__.return_value.isna.return_value.any.return_value = True
    lease.groupby.side_effect = AssertionError("undated volumes would be dropped")
    with pytest.raises(ValueError, match="PROD_DATE"):
        namespace["fit_decline_curve"]("L1", data)
    lease.__getitem__.assert_called_once_with("PROD_DATE")
    lease.groupby.assert_not_called()


def test_engineering_table_distinguishes_assumed_references_from_tested_code():
    page = (BLOG / "engineering-calculations-inside-chatgpt-and-claude.html").read_text(encoding="utf-8")
    table = page.split('<table id="table-5">')[1].split("</table>")[0]
    for heading, edition, references in (
        ("Wall thickness and allowable pressure", "DNV-OS-F101 (2013)", ("Eq. 5.6",)),
        ("Bending with external pressure", "API RP 1111 (2009)", ("4.3.1.2", "Eq. 8", "4.3.2.2", "Eq. 13")),
        ("Free span screening", "DNV-RP-F105 (2006)", ("2.3.3", "2.3.4", "2.5")),
    ):
        row = table.split(f'<th scope="row">{heading}</th>')[1].split("</tr>")[0]
        assert edition in row
        assert "assumed" in row.lower(), edition
        for reference in references:
            assert reference in row
