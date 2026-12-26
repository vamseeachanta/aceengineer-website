"""The independent recalculation audit covers a fixed tool set (PR #477).

compare() must accept a server that has gained tools after the audit, and must still fail
loudly when an audited tool is missing, refused or off by more than 0.1 %.
"""

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "mcp-recalculation"))

import check  # noqa: E402

JOBS = [("bollard_pull_required", 1, {}, {"wind_force_tf": 2.0})]


def test_tools_added_after_the_audit_do_not_fail_it(capsys):
    check.compare(JOBS, {"tools": ["bollard_pull_required", "weight_budget"], "results": [{"wind_force_tf": 2.0}]})
    assert "| bollard_pull_required | 1 |" in capsys.readouterr().out


def test_a_missing_audited_tool_fails():
    with pytest.raises(ValueError, match="bollard_pull_required"):
        check.compare(JOBS, {"tools": ["weight_budget"], "results": [{"wind_force_tf": 2.0}]})


@pytest.mark.parametrize("value", [1001.0, 999.0])
def test_exactly_one_tenth_percent_passes(value, capsys):
    jobs = [("bollard_pull_required", 1, {}, {"wind_force_tf": 1000.0})]
    check.compare(jobs, {"tools": ["bollard_pull_required"], "results": [{"wind_force_tf": value}]})


def test_more_than_one_tenth_percent_fails(capsys):
    with pytest.raises(SystemExit, match="Investigate"):
        check.compare(JOBS, {"tools": ["bollard_pull_required"], "results": [{"wind_force_tf": 2.0021}]})


@pytest.mark.parametrize("bad", [float("nan"), None, True, float("inf"), "2026-12-25"])
def test_non_numbers_from_the_tool_are_refused(bad, capsys):
    with pytest.raises(ValueError, match="not a finite number"):
        check.compare(JOBS, {"tools": ["bollard_pull_required"], "results": [{"wind_force_tf": bad}]})


def test_wind_reference_uses_the_b101_air_density():
    """DNV-OS-C301 Ch. 2 Sec. 1 B101: air 1.222 kg/m3. Case 5: 0.5 x 1.222 x 10^2 x 100 = 6110 N."""
    cases = list(check.marine.bollard_pull_required())
    assert cases[4][1]["wind_force_tf"] == pytest.approx(6110 / 9806.65, rel=1e-12)
    for args, expected in cases:
        area = sum(p["area_m2"] * p["shape_coefficient"] * p["height_coefficient"] for p in args["wind_parts"])
        wind = args["wind_speed_m_s"]
        assert expected["wind_force_tf"] == pytest.approx(0.5 * 1.222 * wind**2 * area / 9806.65, rel=1e-12)
