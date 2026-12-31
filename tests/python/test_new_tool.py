"""Exercise the CLI offline. Set DIGITALMODEL_CHECKOUT for the two public rebuilds."""

import ast
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import pytest

from scripts.reusable.new_tool import type_guard

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/reusable/new_tool.py"
EXAMPLES = Path(__file__).parent / "fixtures/new_tool"
REAL = os.environ.get("DIGITALMODEL_CHECKOUT")


def invoke(spec, engine, out, *args, python=sys.executable):
    return subprocess.run([python, SCRIPT, spec, "--digitalmodel", engine, "--out", out, *args],
                          text=True, capture_output=True, timeout=45)


@pytest.fixture
def setup(tmp_path):
    engine = tmp_path / "engine"
    package = engine / "src/digitalmodel"
    package.mkdir(parents=True)
    (package / "__init__.py").touch()
    (package / "sample.py").write_text("""
import math

def distance(speed, duration):
    return speed * duration

def reciprocal(speed, duration):
    return 1 / (1 / speed + 1 / duration)

def decay(speed, duration):
    return math.exp(-speed / duration)

def exponential(speed, duration):
    return speed / math.exp(duration)

def power(speed, duration):
    return speed / (2.0 ** duration)

def distances(speed, duration):
    travel = speed * duration
    return {"outbound": travel, "round_trip": travel + travel}

def invalid(speed, duration):
    return speed * duration * 1e308

def branching(speed, duration):
    if speed > duration:
        return duration
    return speed
""")

    def git(*args):
        subprocess.run(["git", "-C", engine, *args], check=True, capture_output=True)

    git("init", "-b", "main")
    git("add", "src")
    git("-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "fixture")
    git("update-ref", "refs/remotes/origin/main", "HEAD")
    spec = tmp_path / "distance.yaml"
    spec.write_text("""name: travel_distance
function: digitalmodel.sample.distance
method: Distance at constant speed in metres.
inputs:
  speed_m_s: {from: speed, unit: m/s, minimum: 0, maximum: 12}
  time_s: {from: duration, unit: s, minimum: 0}
outputs:
  distance_m: {from: return, unit: m}
limits: [Constant speed on a straight path.]
sources: [Definition of speed]
direction: {time_s: +distance_m}
examples:
  - {speed_m_s: 3, time_s: 2}
  - {speed_m_s: 4, time_s: 5}
""")
    return spec, engine, tmp_path / "out"


def snapshot(out):
    return {p.relative_to(out): (p.read_bytes(), p.stat().st_mtime_ns) for p in out.rglob("*") if p.is_file()}


def test_dry_build_and_repeat(setup):
    spec, engine, out = setup
    dry = invoke(*setup, "--dry")
    assert dry.returncode == 0 and not out.exists(), dry.stderr
    assert not list(engine.rglob("*.pyc"))
    run = invoke(*setup)
    assert run.returncode == 0, run.stderr
    before = snapshot(out)
    assert len(before) == 12
    assert all(str(p) in dry.stdout for p in before)
    assert all("travel_distance" in p.name or "travel-distance" in p.name for p in before)
    golden = json.loads((out / "tests/js/fixtures/mcp-golden/travel_distance.json").read_text())
    assert [c["outcome"]["result"] for c in golden["cases"][:2]] == [{"distance_m": 6}, {"distance_m": 20}]
    assert "field required" in golden["cases"][2]["refused"]
    page = (out / "docs/mcp/tools/travel_distance.md").read_text()
    assert "Arguments:\n\n```json" in page and "Result:\n\n```json" in page
    assert json.loads(page.split("```json")[2].split("```")[0]) == golden["cases"][0]["outcome"]["result"]
    fixture = json.loads((out / "tests/parity/mcp-parity/travel_distance.json").read_text())
    assert len(fixture["cases"]) == 4
    assert fixture["digitalmodel"]["commit_is_origin_main"]
    for case in fixture["cases"]:
        args = case["arguments"]
        assert case["expected"] == {"distance_m": args["speed_m_s"] * args["time_s"]}
    again = invoke(*setup)
    assert again.returncode == 0 and "0 new" in again.stdout, again.stderr
    assert snapshot(out) == before
    fresh = out.with_name("fresh")
    assert invoke(spec, engine, fresh).returncode == 0
    assert {p: data for p, (data, _) in before.items()} == {p: data for p, (data, _) in snapshot(fresh).items()}


@pytest.mark.parametrize("function,sign,speed,duration", [
    ("reciprocal", "+", 0, 2),
    ("decay", "+", 3, 0),
    ("exponential", "-", 3, 800),
    ("power", "-", 3, 1024),
])
def test_refuse_nonfinite_intermediate(setup, function, sign, speed, duration):
    """Python raises, but unchecked JavaScript would return a finite zero."""
    spec, _, out = setup
    spec.write_text(spec.read_text().replace("sample.distance", f"sample.{function}")
                    .replace("+distance_m", f"{sign}distance_m"))
    run = invoke(*setup)
    assert run.returncode == 0, run.stderr
    source = (out / "mcp-server/tools/travel-distance.js").read_text()
    check = f"""
const args = {{ speed_m_s: {speed}, time_s: {duration} }};
require('node:assert/strict').throws(() => compute(args), RefusedInput);
"""
    subprocess.run(["node", "-"], cwd=ROOT / "mcp-server/tools", input=source + check,
                   text=True, check=True)


def test_different_engine_changes_result_and_output_mapping(setup):
    spec, _, out = setup
    spec.write_text(spec.read_text().replace("sample.distance", "sample.distances")
                    .replace("from: return, unit: m}", "from: round_trip, unit: m}\n  one_way_m: {from: outbound, unit: m}"))
    run = invoke(*setup)
    assert run.returncode == 0, run.stderr
    golden = json.loads((out / "tests/js/fixtures/mcp-golden/travel_distance.json").read_text())
    assert golden["cases"][0]["outcome"]["result"] == {"distance_m": 12, "one_way_m": 6}


def test_decimal_examples_and_bounds(setup):
    spec, _, out = setup
    spec.write_text(spec.read_text().replace("maximum: 12", "maximum: +1.2e1")
                    .replace("time_s: 2", "time_s: 2e-1"))
    run = invoke(*setup)
    assert run.returncode == 0, run.stderr
    golden = json.loads((out / "tests/js/fixtures/mcp-golden/travel_distance.json").read_text())
    assert golden["cases"][0]["arguments"]["time_s"] == 0.2
    assert golden["cases"][0]["outcome"]["result"]["distance_m"] == pytest.approx(0.6)
    source = (out / "mcp-server/tools/travel-distance.js").read_text()
    check = "require('node:assert/strict').equal(metadata.inputSchema.properties.speed_m_s.maximum, 12);"
    subprocess.run(["node", "-"], cwd=ROOT / "mcp-server/tools", input=source + check,
                   text=True, check=True)


def test_array_guard_requires_numpy_binding(monkeypatch):
    # The offline fixture needs only the module identity, not a NumPy installation.
    numpy = object()
    monkeypatch.setitem(sys.modules, "numpy", numpy)
    guard = ast.parse("isinstance(value, np.ndarray)", mode="eval").body
    assert type_guard(guard, {"np": numpy})
    assert not type_guard(guard, {"np": object()})
    assert not type_guard(ast.parse("isinstance(value, np.integer)", mode="eval").body, {"np": numpy})


@pytest.mark.parametrize("old,new,error", [
    ("travel_distance", "../escape", "unsafe"),
    ("digitalmodel.sample.distance", "os.system", "digitalmodel"),
    ("sample.distance", "sample.invalid", "non-finite"),
    ("sample.distance", "sample.branching", "unsupported"),
    ("from: duration", "from: elapsed", "engine parameter"),
    ("maximum: 12", "maximum: -1", "range"),
    ("unit: m/s", "unit: ''", "unit"),
    ("time_s: 2", "time_s: .nan", "finite"),
    ("time_s: 2", "time_s: 12:30", "finite"),
    ("time_s: 2", "time_s: 010", "finite"),
    ("time_s: 2", "time_s: 1:40.0", "finite"),
    ("time_s: 2", "time_s: 1_00", "finite"),
    ("time_s: 2", "time_s: 0x64", "finite"),
    ("time_s: 2", "time_s: !!int 010", "finite"),
    ("maximum: 12", "exclusiveMaximum: 0110", "finite"),
    ("maximum: 12", "maximum: +012.5", "finite"),
    ("minimum: 0", "minimum: -1:30", "finite"),
    ("+distance_m", "-distance_m", "disagrees"),
    ("from: return", "from: missing", "engine result fields"),
    ("speed_m_s: 3", "speed_m_s: 13", "range"),
    ("time_s: 2", "duration: 2", "missing"),
    ("time_s: 2", "time_s: 2, time_s: 9", "duplicate"),
    ("time_s: 2", "time_s: 2, expected: 7", "unexpected"),
])
def test_reject_before_writing(setup, old, new, error):
    spec, _, out = setup
    spec.write_text(spec.read_text().replace(old, new))
    run = invoke(*setup)
    assert run.returncode != 0 and error in run.stderr, run.stderr
    assert not out.exists()


def test_conflict_symlink_and_dirty_checkout(setup):
    _, engine, out = setup
    conflict = out / "scripts/mcp/report-tools/travel_distance.js"
    conflict.parent.mkdir(parents=True)
    conflict.write_text("hand edited")
    before = snapshot(out)
    assert "overwrite" in invoke(*setup).stderr
    assert snapshot(out) == before
    (out / "tests").symlink_to(engine, target_is_directory=True)
    assert "symlink" in invoke(*setup).stderr
    assert snapshot(out) == before
    (engine / "src/digitalmodel/sample.py").write_text("raise RuntimeError")
    assert "clean checkout" in invoke(*setup).stderr


@pytest.mark.skipif(not REAL, reason="set DIGITALMODEL_CHECKOUT for real engine rebuilds")
@pytest.mark.parametrize("name", ["sling_tension", "morison_pipe_loads"])
def test_rebuild_all_results(tmp_path, name):
    """Compare regenerated Python answers and Node ports with the existing tools."""
    spec = EXAMPLES / f"{name}.yaml"
    run = invoke(spec, REAL, tmp_path, python=os.getenv("DIGITALMODEL_PYTHON", sys.executable))
    assert run.returncode == 0, run.stderr
    path = Path("tests/js/fixtures/mcp-golden") / f"{name}.json"
    original = json.loads((ROOT / path).read_text())["cases"]
    rebuilt = json.loads((tmp_path / path).read_text())["cases"]
    for case in rebuilt[:2]:
        old = next(c for c in original if c["arguments"] == case["arguments"])
        assert old["outcome"] == case["outcome"]
    # Supply the real shared JS dependencies without modifying the checkout.
    for rel in ("mcp-server/tools/common.js", "mcp-server/editions.js"):
        shutil.copyfile(ROOT / rel, tmp_path / rel)
    module = Path("mcp-server/tools") / (name.replace("_", "-") + ".js")
    parity = Path("tests/parity/mcp-parity") / f"{name}.json"
    cases = [c["arguments"] for c in original if "outcome" in c]
    for base in (ROOT, tmp_path):
        cases.extend(c["arguments"] for c in json.loads((base / parity).read_text())["cases"])
    js = """
const [old, rebuilt] = process.argv.slice(1).map(file => require(file));
for (const args of JSON.parse(require('node:fs').readFileSync(0))) {
  const reference = old.compute(args).result;
  const actual = rebuilt.compute(args).result;
  require('node:assert/strict').deepEqual(actual, reference);
}
"""
    subprocess.run(["node", "-e", js, ROOT / module, tmp_path / module],
                   input=json.dumps(cases), text=True, check=True)
