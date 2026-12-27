"""Exercise tool_check through its public CLI, including drift in isolated copies."""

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


def test_drift_and_missing_inputs(tmp_path):
    # Keep the handler and comparison libraries real. Mutate only temporary data.
    for path in (SCRIPT, Path("docs/mcp/tools/wave_number.md"),
                 Path("tests/js/fixtures/mcp-golden/wave_number.json"),
                 Path("tests/js/fixtures/mcp-discovery/wave_number.json"),
                 Path("tests/parity/mcp-parity/wave_number.json")):
        (tmp_path / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / path, tmp_path / path)
    for path in ("mcp-server", "scripts/mcp-live-check.js", "scripts/mcp-parity",
                 "tests/mcp-acceptance", "tests/js/mcp-tools", "tests/parity/compare.js"):
        (tmp_path / path).symlink_to(ROOT / path, target_is_directory=(ROOT / path).is_dir())

    good = run("wave_number", root=tmp_path)
    assert good.returncode == 0, good.stdout + good.stderr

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
