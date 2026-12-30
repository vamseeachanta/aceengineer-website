"""Production history and method claims in the worked MCP article."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BSEE = ROOT / ".planning/dhc1/evidence/fri18-G-MCP/data-bsee"
ARTICLE = ROOT / "content/blog/engineering-calculations-inside-chatgpt-and-claude.html"


@pytest.mark.parametrize("omit_year, start, error", [
    ("2025", "202405", "gap between 202412 and 202601"),
    (None, "202610", "no production months"),
    (None, "202405", None),
])
def test_monthly_export(tmp_path, omit_year, start, error):
    history = json.loads((BSEE / "monthly.json").read_text())
    # One OGOR-A row per staged monthly total.
    with (tmp_path / "ogoradelimit.txt").open("w") as raw:
        for month, oil in zip(history["months"], history["monthly_oil_bbl"], strict=True):
            if month[:4] != omit_year:
                print(f"lease,,{month.replace('-', '')},,,{oil},,,,,,,,EW873", file=raw)
    out = tmp_path / "export.json"
    run = subprocess.run(
        [sys.executable, "-I", BSEE / "process.py", tmp_path, "EW873",
         "--out", out, "--start", start],
        capture_output=True, text=True,
    )
    if error:
        assert run.returncode != 0
        assert error in run.stderr
        assert not out.exists()
    else:
        assert run.returncode == 0, run.stderr
        exported = json.loads(out.read_text())
        for key in ("first_month", "months", "monthly_oil_bbl", "monthly_oil_rate_bopd"):
            assert exported[key] == history[key]


def test_splash_zone_screen_limits():
    row = ARTICLE.read_text().split("Splash zone lift</th>")[1].split("</tr>")[0]
    assert "adds slamming and varying buoyancy" in row
    assert "omits drag and inertia" in row
    assert "does not verify sling tension" in row
    assert "different load combination" in row


def test_table_5_marks_unconfirmed_references():
    table = ARTICLE.read_text().split('<table id="table-5">')[1].split("</table>")[0]
    for locator in ("F109 §3.6.4", "F109 Tables 3-9 and 3-10", "F105 §3.4",
                    "C205 §7.2", "H103 §4.3 and §4.4", "C203 Appendix B"):
        assert f"{locator} (assumed)" in table
