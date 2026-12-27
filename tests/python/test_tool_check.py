"""Exercise tool_check through its public CLI, including drift in isolated copies."""

import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = Path("scripts/reusable/tool_check.py")


def run(*arguments, root=ROOT):
    return subprocess.run(
        [sys.executable, root / SCRIPT, *arguments],
        capture_output=True, text=True, timeout=60,
    )


@pytest.mark.parametrize("name", ["wave_number", "microgrid_load_step_screen"])
def test_real_tools_repeat(name):
    first = run(name)
    assert first.returncode == 0, first.stdout + first.stderr
    assert first.stdout.startswith(f"| {name} | Status | Evidence |")
    for point in ("Schema and units", "Field descriptions", "Refusals", "Page examples",
                  "Golden cases", "Digitalmodel parity", "Page text", "Answer size", "Answer speed"):
        assert f"| {point} | PASS |" in first.stdout
    second = run(name)
    assert second.returncode == 0
    assert second.stdout == first.stdout


@pytest.mark.parametrize("args", [
    [], ["../wave_number"], ["wave_number;exit"], ["wave_number", "--max-ms", "nan"],
    ["wave_number", "--max-bytes", "0"], ["unknown_deckhand_tool"],
])
def test_bad_input(args):
    result = run(*args)
    assert result.returncode != 0
    assert "error:" in result.stderr or "unknown Deckhand tool" in result.stdout


def test_tight_limits_fail_independently_of_engineering():
    result = run("wave_number", "--max-bytes", "1", "--max-ms", "1e-9")
    assert result.returncode == 1
    assert "| Answer size | FAIL |" in result.stdout
    assert "| Answer speed | FAIL |" in result.stdout
    assert "| Digitalmodel parity | PASS |" in result.stdout


def sandbox(root, name):
    """Copy one tool's page and fixtures. Keep the handler and comparison libraries real."""
    for path in (SCRIPT, Path(f"docs/mcp/tools/{name}.md"),
                 Path(f"tests/js/fixtures/mcp-golden/{name}.json"),
                 Path(f"tests/js/fixtures/mcp-discovery/{name}.json"),
                 Path(f"tests/parity/mcp-parity/{name}.json")):
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / path, root / path)
    for path in ("mcp-server", "scripts/mcp-live-check.js", "scripts/mcp-parity",
                 "tests/mcp-acceptance", "tests/js/mcp-tools", "tests/parity/compare.js"):
        (root / path).symlink_to(ROOT / path, target_is_directory=(ROOT / path).is_dir())
    good = run(name, root=root)
    assert good.returncode == 0, good.stdout + good.stderr


def edit_json(path, change):
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data), encoding="utf-8")


def test_missing_parity_output_fails(tmp_path):
    # The tool returns nadir_within_limit for every case, so every case must expect it.
    name = "microgrid_load_step_screen"
    sandbox(tmp_path, name)
    parity = tmp_path / f"tests/parity/mcp-parity/{name}.json"
    edit_json(parity, lambda d: d["cases"][6]["expected"].pop("nadir_within_limit"))
    result = run(name, root=tmp_path)
    assert result.returncode == 1
    assert "| Digitalmodel parity | FAIL | Synthetic nadir limit 59.8 Hz breached" in result.stdout
    assert "lacks expected nadir_within_limit |" in result.stdout


def test_missing_golden_refusal_fails(tmp_path):
    sandbox(tmp_path, "wave_number")
    golden = tmp_path / "tests/js/fixtures/mcp-golden/wave_number.json"
    edit_json(golden, lambda d: d.update(cases=[c for c in d["cases"] if not c.get("refused")]))
    result = run("wave_number", root=tmp_path)
    assert result.returncode == 1
    assert "| Refusals | FAIL | need at least one golden refusal |" in result.stdout


def test_swapped_prompt_inputs_fail(tmp_path):
    sandbox(tmp_path, "wave_number")
    page = tmp_path / "docs/mcp/tools/wave_number.md"
    text = page.read_text(encoding="utf-8")
    assert text.count("10 s wave in 20 m") == 1
    page.write_text(text.replace("10 s wave in 20 m", "20 s wave in 10 m"), encoding="utf-8")
    result = run("wave_number", root=tmp_path)
    assert result.returncode == 1
    assert "| Page text | FAIL | prompt gives 20 s, not a s input |" in result.stdout
    assert "| Page examples | PASS |" in result.stdout


def test_unit_values_domain():
    spec = importlib.util.spec_from_file_location("tool_check", ROOT / SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    schema = {"$.a_m": {"unit": "m"}, "$.flag": {"unit": "m"}, "$.rows": {"unit": "kN"},
              "$.rows[]": {}, "$.name": {"unit": "m"}, "$.none": {}, "$.blank": {"unit": " "}}
    args = {"a_m": 2.5, "flag": True, "rows": [1, [3]], "name": "20", "none": 4, "blank": 5,
            "unknown": 6, "missing": None}
    assert list(module.unit_values(args, schema)) == [("m", 2.5), ("kN", 1), ("kN", 3)]


def test_drift_and_missing_inputs(tmp_path):
    sandbox(tmp_path, "wave_number")
    page = tmp_path / "docs/mcp/tools/wave_number.md"
    text = page.read_text(encoding="utf-8")
    page.write_text(text.replace("defaults to 9.80665", "defaults to 0"), encoding="utf-8")
    stale = run("wave_number", root=tmp_path)
    assert stale.returncode == 1
    assert "| Page text | FAIL | gravity_m_s2 default" in stale.stdout
    assert "| Page examples | PASS |" in stale.stdout

    page.write_text(text.replace("10 s wave", "11 s wave").replace("Warning:", "Mistake:"), encoding="utf-8")
    fixtures = tmp_path / "tests/js/fixtures"
    baseline = fixtures / "mcp-discovery/wave_number.json"
    data = json.loads(baseline.read_text(encoding="utf-8"))
    data["fields"]["$.period_s"]["unit"] = "wrong"
    data["guidance"].append("missing field guidance")
    baseline.write_text(json.dumps(data), encoding="utf-8")
    golden = fixtures / "mcp-golden/wave_number.json"
    data = json.loads(golden.read_text(encoding="utf-8"))
    next(c for c in data["cases"] if c.get("refused"))["refused"] = "wrong"
    next(c for c in data["cases"] if c.get("outcome"))["outcome"]["references"] = []
    golden.write_text(json.dumps(data), encoding="utf-8")
    parity = tmp_path / "tests/parity/mcp-parity/wave_number.json"
    data = json.loads(parity.read_text(encoding="utf-8"))
    data["cases"][0]["expected"]["wave_number_rad_per_m"] *= 2
    parity.write_text(json.dumps(data), encoding="utf-8")

    bad = run("wave_number", root=tmp_path)
    assert bad.returncode == 1
    for point in ("Schema and units", "Field descriptions", "Refusals", "Page examples",
                  "Golden cases", "Digitalmodel parity", "Page text"):
        assert f"| {point} | FAIL |" in bad.stdout, bad.stdout
    assert "prompt gives 11" in bad.stdout
    assert "wave_number_rad_per_m" in bad.stdout

    parity.unlink()
    missing = run("wave_number", root=tmp_path)
    assert missing.returncode == 1
    assert "tests/parity/mcp-parity/wave_number.json" in missing.stdout
