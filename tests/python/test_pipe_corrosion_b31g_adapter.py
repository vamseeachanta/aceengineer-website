"""The B31G fixture adapter must refuse bad inputs before calling the engine."""

import datetime as dt
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "mcp-parity"))
from generate_worldenergydata import CASES, pipe_corrosion_b31g  # noqa: E402

BASE = json.loads(CASES.read_text())["tools"]["pipe_corrosion_b31g"]["cases"][0]["arguments"]


@pytest.fixture
def engine(monkeypatch):
    workflow = SimpleNamespace(_failure_pressure_b31g=Mock(return_value=18.0), _determine_verdict=Mock(return_value="accept"))
    monkeypatch.setitem(sys.modules, "worldenergydata.pipeline_safety.workflow", workflow)
    return workflow


@pytest.mark.parametrize("key", BASE)
def test_missing_or_invalid_scalar(key, engine):
    missing = BASE.copy()
    del missing[key]
    with pytest.raises(ValueError, match=key):
        pipe_corrosion_b31g(missing)
    for bad in (True, False, None, float("nan"), float("inf"), 1+0j, dt.datetime(2026, 1, 1),
                dt.timedelta(days=1), "1 MPa", [None, None]):
        with pytest.raises(ValueError, match=key):
            pipe_corrosion_b31g({**BASE, key: bad})
    engine._failure_pressure_b31g.assert_not_called()


@pytest.mark.parametrize("key,value", [
    ("safety_factor", 0.72), ("safety_factor", 1 - 5e-10), ("safety_factor", 1),
    ("safety_factor", 1.25), ("safety_factor", 1 / 0.72), ("safety_factor", 1.39 - 1e-10),
    ("safety_factor", 101),
    ("maop_mpa", 0), ("maop_mpa", 1001), ("depth_pct_wall", 81), ("wall_mm", BASE["od_mm"] / 2),
    ("od_mm", 10001), ("smys_mpa", 2001), ("length_mm", 100001),
])
def test_out_of_domain(key, value, engine):
    with pytest.raises(ValueError, match=key):
        pipe_corrosion_b31g({**BASE, key: value})
    engine._failure_pressure_b31g.assert_not_called()


def test_numpy_real_scalars_only(engine):
    np = pytest.importorskip("numpy")
    for key in BASE:
        for bad in (np.bool_(True), np.ma.masked, np.ma.array(1, mask=True), np.timedelta64(2, "ns"),
                    np.datetime64("2026-01-01"), np.complex128(1), np.float32("nan"),
                    np.ma.masked_all((2, 1)), np.full((2, 1), np.nan)):
            with pytest.raises(ValueError, match=key):
                pipe_corrosion_b31g({**BASE, key: bad})
    with pytest.raises(ValueError, match="safety_factor"):
        pipe_corrosion_b31g({**BASE, "safety_factor": np.float32(1.25)})
    engine._failure_pressure_b31g.assert_not_called()
    for kind in (np.int32, np.uint64, np.float32, np.float64):
        args = {key: kind(2 if key == "safety_factor" else int(value)) for key, value in BASE.items()}
        result = pipe_corrosion_b31g(args)
        assert result["safe_pressure_mpa"] == 9.0
        assert all(type(v) in (int, float) for v in engine._failure_pressure_b31g.call_args.args)
