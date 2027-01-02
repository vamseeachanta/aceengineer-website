"""Run against the same digitalmodel installation used to generate MCP parity cases."""

import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest

PARITY = Path(__file__).resolve().parents[2] / "scripts" / "mcp-parity"
sys.path.insert(0, str(PARITY))
from generate import load_adapter  # noqa: E402

TOOL = "compressor_stage_power"
CASE = json.loads((PARITY / "cases" / f"{TOOL}.json").read_text())["cases"][1]["arguments"]


def test_adapter_compares_power_and_specific_heat_but_excludes_withheld_heat():
    pytest.importorskip("digitalmodel")
    import numpy as np

    adapter = load_adapter(TOOL)
    result = adapter({**CASE, "rate_mmscfd": np.int32(CASE["rate_mmscfd"])})
    assert "rec_heat_btu_d" not in result
    assert result == adapter(CASE)
    assert result["rec_cp_btu_lbmol_f"] == pytest.approx(10.640246)
    assert result["rec_brake_hp"] == pytest.approx(3149.030173)


def test_adapter_refuses_invalid_scalars_in_every_field():
    pytest.importorskip("digitalmodel")
    import numpy as np

    adapter = load_adapter(TOOL)
    invalid = (
        True, np.bool_(True), np.ma.masked, np.ma.masked_all(3), np.nan, np.inf, None,
        timedelta(days=1), datetime(2026, 1, 1), np.timedelta64(1, "D"), np.datetime64("2026-01-01"),
        1 + 0j, np.complex128(1j), "1.0", "bad",
    )
    for field in CASE:
        for value in invalid:
            with pytest.raises((TypeError, ValueError), match=field):
                adapter({**CASE, field: value})
    with pytest.raises(ValueError, match="base_t_f"):
        adapter({**CASE, "base_t_f": 501})
