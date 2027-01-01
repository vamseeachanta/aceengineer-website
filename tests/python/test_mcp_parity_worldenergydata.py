"""A layout refresh must preserve the other worldenergydata tools and their snapshots."""

import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest


def test_layout_refresh_keeps_other_tools_and_records_its_engine(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts/mcp-parity"))
    import generate_worldenergydata as gen

    name = "subsea_layout_length"
    original = json.loads(gen.OUT.read_text())
    # Check coverage before the stub below can hide an adapter lost in a merge.
    assert gen.ADAPTERS.keys() == original["tools"].keys()
    original["tools"].pop(name)
    out = tmp_path / "parity.json"
    out.write_text(json.dumps(original))
    monkeypatch.setattr(gen, "ROOT", tmp_path)
    monkeypatch.setattr(gen, "OUT", out)
    monkeypatch.setattr(gen, "HOLDER_CASES", tmp_path / "leases.json")
    monkeypatch.setattr(gen, "git", lambda repo, cmd, *args: "" if cmd == "status" else "a" * 40)
    module = SimpleNamespace(__file__=str(tmp_path / "layout_optimization.py"))
    monkeypatch.setitem(sys.modules, "worldenergydata.field_development.layout_optimization", module)
    monkeypatch.setitem(gen.ADAPTERS, name, lambda args: {"total_length_km": 0})

    gen.main(["--worldenergydata", str(tmp_path), "--tool", name])

    refreshed = json.loads(out.read_text())
    layout = refreshed["tools"].pop(name)
    assert layout["worldenergydata"]["commit"] == "a" * 40
    assert layout["worldenergydata"]["commit_is_origin_main"] is True
    assert layout["cases"][0]["expected"] == {"total_length_km": 0}
    assert refreshed == original
    assert not gen.HOLDER_CASES.exists()

    module.__file__ = str(tmp_path.parent / "layout_optimization.py")
    with pytest.raises(SystemExit, match="imported worldenergydata"):
        gen.main(["--worldenergydata", str(tmp_path), "--tool", name])
