"""Exercise the CLI in a scratch repository, without regenerating expected values."""

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = Path("scripts/reusable/build_parity_case_specs.py")
EXAMPLES = Path(__file__).parent / "fixtures/build_parity_case_specs"
GOLDEN = Path("tests/js/fixtures/mcp-golden")
SPECS = Path("scripts/mcp-parity/cases")


@pytest.fixture
def run(tmp_path):
    (tmp_path / SCRIPT.parent).mkdir(parents=True)
    shutil.copy(ROOT / SCRIPT, tmp_path / SCRIPT)

    def invoke(manifest, *args):
        return subprocess.run(
            [sys.executable, SCRIPT, manifest, *args], cwd=tmp_path, capture_output=True, text=True
        )

    return invoke


@pytest.mark.parametrize("tool,groups,outputs,shared", [
    ("line_pressure_drop", 3, 16, 5),
    ("pile_axial_capacity_sand_icp05", 2, 8, 9),
])
def test_rebuild_repository_spec(run, tmp_path, tool, groups, outputs, shared):
    name = f"{tool}.json"
    example = EXAMPLES / name
    manifest = json.loads(example.read_text())
    assert len(manifest["tolerance_groups"]) == groups
    assert len(manifest["outputs"]) == outputs
    assert sum("golden" in case for case in manifest["cases"]) == shared
    (tmp_path / GOLDEN).mkdir(parents=True)
    shutil.copy(ROOT / GOLDEN / name, tmp_path / GOLDEN)

    dry = run(example, "--dry")
    assert dry.returncode == 0, dry.stderr
    assert not (tmp_path / SPECS).exists()

    first = run(example)
    assert first.returncode == 0, first.stderr
    target = tmp_path / SPECS / name
    data = target.read_bytes()
    assert json.loads(data) == json.loads((ROOT / SPECS / name).read_bytes())
    timestamp = target.stat().st_mtime_ns
    again = run(example)
    assert again.returncode == 0, again.stderr
    assert "unchanged" in again.stdout
    assert target.read_bytes() == data
    assert target.stat().st_mtime_ns == timestamp

    # A pre-existing spec can use different indentation and numeric spelling.
    shutil.copy(ROOT / SPECS / name, target)
    assert "unchanged" in run(example).stdout
    assert target.read_bytes() == (ROOT / SPECS / name).read_bytes()


@pytest.mark.parametrize("tool", [
    "lateral_pile_response", "stress_joint_profile",  # input-scaled closure limits
    "cad_feature_feasibility_check", "spudcan_stiff_over_soft_zheng_2016",  # known drift
])
def test_round_trip_special_outputs(run, tmp_path, tool):
    name = f"{tool}.json"
    spec = json.loads((ROOT / SPECS / name).read_text())
    manifest = spec | {"tolerance_groups": spec["outputs"], "outputs": {p: p for p in spec["outputs"]}}
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest))
    result = run(path)
    assert result.returncode == 0, result.stderr
    assert json.loads((tmp_path / SPECS / name).read_text()) == spec


@pytest.fixture
def manifest():
    return {
        "tool": "sample",
        "ported_from": ["example.calculate"],
        "tolerance_groups": {"exact": {"rel": 0, "abs": 0, "basis": "integer count"}},
        "outputs": {"rows[].count": "exact", "total": "exact"},
        "cases": [{"label": "single", "arguments": {"items": [1]}}],
    }


def test_inline_cases_need_no_fixture(run, tmp_path, manifest):
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest))
    result = run(path)
    assert result.returncode == 0, result.stderr
    spec = json.loads((tmp_path / SPECS / "sample.json").read_text())
    assert spec["cases"] == manifest["cases"]
    assert spec["outputs"] == dict.fromkeys(manifest["outputs"], manifest["tolerance_groups"]["exact"])

    manifest["cases"][0]["arguments"]["items"] = [True]
    path.write_text(json.dumps(manifest))
    assert run(path).returncode == 0
    updated = json.loads((tmp_path / SPECS / "sample.json").read_text())
    assert updated["cases"][0]["arguments"]["items"][0] is True


@pytest.mark.parametrize("change,message", [
    ({"outputs": {"missing": "other"}}, "unmapped output"),
    ({"outputs": {"rows[0].count": "exact"}}, "invalid output path"),
    ({"cases": [{"label": "a", "arguments": {"x": 1}}] * 2}, "duplicate case label"),
    ({"cases": [{"golden": "unknown"}]}, "missing or invalid file"),
    ({"cases": [{"label": "a", "arguments": {"x": float("nan")}}]}, "number out of range"),
    ({"cases": [{"label": "a", "arguments": {}, "expected": {}}]}, "label and arguments"),
    ({"tool": "../bad"}, "invalid tool"),
    ({"tool": "_fixture"}, "invalid tool"),
    ({"known_drift": {"outputs": ["total"]}}, "known_drift.issue"),
    ({"known_drift": {"issue": "#1", "outputs": ["other"]}}, "known_drift.outputs"),
    ({"tolerance_groups": {"exact": {"basis": "missing limits"}}}, "rel"),
    ({"tolerance_groups": {"exact": {"rel": 0, "basis": "missing abs"}}}, "abs"),
    ({"tolerance_groups": {"exact": {"rel": False, "abs": 0, "basis": "count"}}}, "nonnegative"),
    ({"tolerance_groups": {"exact": {"rel": 0, "abs": -1, "basis": "count"}}}, "nonnegative"),
])
def test_bad_input_preserves_existing_file(run, tmp_path, manifest, change, message):
    target = tmp_path / SPECS / "sample.json"
    target.parent.mkdir(parents=True)
    target.write_text("{}")
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest | change))
    result = run(path)
    assert result.returncode != 0
    assert message in result.stderr
    assert target.read_text() == "{}"
    assert list(target.parent.iterdir()) == [target]


def test_duplicate_output_key_is_not_silently_overwritten(run, tmp_path, manifest):
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest).replace('"total":', '"total": "other", "total":'))
    assert "duplicate JSON key" in run(path).stderr
    assert not (tmp_path / SPECS).exists()


def test_golden_references_are_unambiguous_and_successful(run, tmp_path, manifest):
    fixture = tmp_path / GOLDEN / "sample.json"
    fixture.parent.mkdir(parents=True)
    case = {"label": "first", "arguments": {"items": [1]}, "outcome": {}}
    path = tmp_path / "manifest.json"
    manifest["cases"].append({"golden": "first", "label": "single"})
    path.write_text(json.dumps(manifest))
    for cases, message in [
        ([case], "duplicate case label"),
        ([case, case], "duplicate golden case label"),
        ([case | {"label": "second"}], "unknown golden case"),
        ([case | {"refused": "invalid"}], "expected a successful golden case"),
    ]:
        fixture.write_text(json.dumps({"tool": "sample", "cases": cases}))
        result = run(path)
        assert result.returncode != 0
        assert message in result.stderr
        assert not (tmp_path / SPECS).exists()


def test_unsafe_destination_is_rejected(run, tmp_path, manifest):
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest))
    target = tmp_path / SPECS / "sample.json"
    target.parent.mkdir(parents=True)
    target.symlink_to(path)
    result = run(path)
    assert result.returncode != 0
    assert "unsafe output path" in result.stderr
    assert json.loads(path.read_text()) == manifest


def test_tolerance_cannot_underflow_to_zero(run, tmp_path, manifest):
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest).replace('"rel": 0', '"rel": 1e-999'))
    result = run(path)
    assert result.returncode != 0
    assert "number out of range" in result.stderr
    assert not (tmp_path / SPECS).exists()
