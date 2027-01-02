"""Keep the worldenergydata generator, case inputs and expected fixture in sync."""

import datetime as dt
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "mcp-parity"))
import generate_worldenergydata as generator  # noqa: E402


def test_worldenergydata_fixture_matches_adapters_and_case_spec():
    spec = json.loads(generator.CASES.read_text(encoding="utf-8"))
    fixture = json.loads(generator.OUT.read_text(encoding="utf-8"))
    assert generator.ADAPTERS.keys() == spec["tools"].keys() == fixture["tools"].keys()
    for tool in fixture["tools"].values():
        for case in tool["cases"]:
            assert case.pop("expected")
    assert {key: fixture[key] for key in spec} == spec


@pytest.fixture
def chain_case(monkeypatch):
    # Use a single matching row so an accidental equality with 120.0 is observable.
    fixture = json.loads(generator.OUT.read_text(encoding="utf-8"))
    case = fixture["tools"]["mooring_chain_mbl"]["cases"][0]
    row = SimpleNamespace(component_type="chain", size_mm=float(case["arguments"]["diameter_mm"]), **case["expected"])
    engine = SimpleNamespace(load_mooring_components=lambda path: [row])
    monkeypatch.setitem(sys.modules, "worldenergydata.subsea.models.mooring", engine)
    monkeypatch.setattr(generator, "WORLDENERGYDATA", Path("."))
    return case


def test_chain_adapter_refuses_invalid_fields_by_name(chain_case):
    args = chain_case["arguments"]
    for field in args:
        for value in (complex(args["diameter_mm"]), True, False, None, float("nan"), float("inf"),
                      dt.timedelta(days=120), dt.datetime(2026, 1, 1), "", "120 mm", [args[field]]):
            with pytest.raises(ValueError, match=field):
                generator.mooring_chain_mbl({**args, field: value})
        with pytest.raises(ValueError, match=field):
            generator.mooring_chain_mbl({k: v for k, v in args.items() if k != field})


def test_chain_adapter_accepts_numpy_sizes_but_refuses_non_real_scalars_and_arrays(chain_case):
    np = pytest.importorskip("numpy")
    args = chain_case["arguments"]
    size = args["diameter_mm"]
    for valid in (np.int32(size), np.float64(size)):
        assert generator.mooring_chain_mbl({**args, "diameter_mm": valid}) == chain_case["expected"]
    for field in args:
        for value in (np.array(args[field]), np.ma.masked, np.ma.array(args[field], mask=True),
                      np.bool_(True), np.timedelta64(size, "ns"), np.datetime64("2026-01-01"), np.complex64(size)):
            with pytest.raises(ValueError, match=field):
                generator.mooring_chain_mbl({**args, field: value})
