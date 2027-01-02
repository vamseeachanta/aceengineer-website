"""Exercise tool_check through its public CLI, including drift in isolated copies."""

import json
from datetime import datetime, timedelta
from pathlib import Path
import re
import shutil
import subprocess
import sys

import pytest

from scripts.reusable import tool_check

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


def sandbox(root, name, parity=None, *, copy_server=False):
    """Copy one tool's page and fixtures. Keep the handler and comparison libraries real."""
    for path in (SCRIPT, SCRIPT.with_name("tool_test_builder.py"), Path(f"docs/mcp/tools/{name}.md"),
                 Path("tests/parity/compare.js"), Path("tests/parity/fixture.js"),
                 Path(f"tests/js/fixtures/mcp-golden/{name}.json"),
                 Path(f"tests/js/fixtures/mcp-discovery/{name}.json"),
                 parity or Path(f"tests/parity/mcp-parity/{name}.json")):
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / path, root / path)
    if copy_server:
        shutil.copytree(ROOT / "mcp-server", root / "mcp-server")
    else:
        (root / "mcp-server").symlink_to(ROOT / "mcp-server", target_is_directory=True)
    for path in ("scripts/mcp-live-check.js", "scripts/mcp-parity",
                 "tests/mcp-acceptance", "tests/js/mcp-tools"):
        (root / path).symlink_to(ROOT / path, target_is_directory=(ROOT / path).is_dir())
    good = run(name, root=root)
    # The torque fixture records known numerical drift. The checker must still
    # report it, independently of whether the page states the right torque unit.
    if name == "soft_string_torque_drag" and good.returncode == 1:
        assert good.stdout.count("| FAIL |") == 1, good.stdout
        assert "| Digitalmodel parity | FAIL |" in good.stdout
        assert "surface_torque_off_bottom_knm" in good.stdout
        assert "| Page text | PASS |" in good.stdout
    else:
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


@pytest.mark.parametrize("name,case,field,before,after,message", [
    ("microgrid_load_step_screen", 6, "nadir_within_limit", "nadir_within_limit: within,",
     "nadir_within_limit: within === false ? undefined : within,", "lacks expected nadir_within_limit |"),
    ("pipe_burst", 7, "pass_fail", "pass_fail: atMost(",
     "pass_fail: args.net_internal_pressure_mpa === 28 && args.pressure_type === 'design_pressure'"
     " ? undefined : atMost(", "lacks an expected verdict (pass_fail) |"),
    # Keep the screening and sensitivity verdicts while dropping the failing main verdict.
    ("riser_viv_screen", 13, "long_riser_pass_fail", "result.long_riser_pass_fail = long.main.verdict;",
     "if (args.exposure !== 1) result.long_riser_pass_fail = long.main.verdict;",
     "lacks expected long_riser_pass_fail |"),
], ids=["microgrid-limit", "pipe-design-check", "long-riser-failure"])
def test_verdict_absent_from_both_fixture_and_reply(tmp_path, name, case, field, before, after, message):
    sandbox(tmp_path, name, copy_server=True)
    tool = tmp_path / "mcp-server/tools" / (name.replace("_", "-") + ".js")
    source = tool.read_text(encoding="utf-8")
    assert source.count(before) == 1
    tool.write_text(source.replace(before, after), encoding="utf-8")
    parity = tmp_path / f"tests/parity/mcp-parity/{name}.json"
    edit_json(parity, lambda d: d["cases"][case]["expected"].pop(field))
    result = run(name, root=tmp_path)
    assert result.returncode == 1
    assert "| Digitalmodel parity | FAIL |" in result.stdout
    assert message in result.stdout


@pytest.mark.parametrize("name,case,keep,before,after,message", [
    # A design check skipped for thick walls. Its golden case with the same inputs has a verdict.
    ("pipe_burst", -1, ["burst_pressure_mpa"], "if (checked) {",
     "if (checked && result.form === 'thin_wall') {", "lacks an expected verdict (pass_fail)"),
    # A parity case with no reference value, and a reply that drops the value for that case.
    ("wave_number", 4, [], "result.depth_regime = regime;",
     "result.depth_regime = regime; if (period === 3) delete result.wave_number_rad_per_m;",
     "lacks expected wave_number_rad_per_m"),
], ids=["pipe-thick-wall-check", "wave-empty-case"])
def test_case_must_expect_outputs_from_its_inputs(tmp_path, name, case, keep, before, after,
                                                                   message):
    sandbox(tmp_path, name, copy_server=True)
    tool = tmp_path / "mcp-server/tools" / (name.replace("_", "-") + ".js")
    source = tool.read_text(encoding="utf-8")
    assert source.count(before) == 1
    tool.write_text(source.replace(before, after), encoding="utf-8")
    parity = tmp_path / f"tests/parity/mcp-parity/{name}.json"

    def trim(data):
        expected = data["cases"][case]["expected"]
        data["cases"][case]["expected"] = {k: v for k, v in expected.items() if k in keep}
    edit_json(parity, trim)
    result = run(name, root=tmp_path)
    assert result.returncode == 1
    assert "| Digitalmodel parity | FAIL |" in result.stdout
    assert message in result.stdout


def test_other_engine_parity_is_compared(tmp_path):
    parity = Path("tests/parity/mcp-parity-worldenergydata.json")
    sandbox(tmp_path, "cash_flow_value", parity)
    edit_json(tmp_path / parity, lambda d: d["tools"]["cash_flow_value"]["cases"][0]["expected"].pop("npv"))
    result = run("cash_flow_value", root=tmp_path)
    assert result.returncode == 1
    assert "| worldenergydata parity | FAIL |" in result.stdout
    assert "lacks expected npv" in result.stdout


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


@pytest.mark.parametrize("name,before,after", [
    ("berthing_energy", "1.5, 0.7 and 1.0", "1.5, 0.8 and 1.0"),
    ("pile_axial_capacity_sand_icp05", "qc 10 MPa", "qc -10 MPa"),
    ("pile_axial_capacity_sand_icp05", "qc 10 MPa", "qc 20 MPa"),
    ("gas_well_flowing_bhp", "production_engineering.gas_well_bhp", "production_engineering.gas_well"),
    ("mattress_restraint_spacing", "pipeline.mattress_restraint", "pipeline.other"),
    ("wave_number", "10 s wave in 20 m", "20 seconds wave in 10 metres"),
    ("wave_number", "20 m of water", ".20 m of water"),
    ("wave_number", "20 m of water", "20 ft of water"),
    ("microgrid_load_step_screen", "10 MW load step with 20 MW", "20 MW load step with 10 MW"),
    # Require each description to work independently of the other quantity's name.
    ("microgrid_load_step_screen", "10 MW load step with 20 MW of spinning reserve",
     "20 MW load step with 10 MW available"),
    ("microgrid_load_step_screen", "10 MW load step with 20 MW of spinning reserve",
     "20 MW demand with 10 MW reserve"),
    ("pipe_burst", "SMYS of 448.16 MPa and an SMTS of 530.9", "SMYS of 530.9 MPa and an SMTS of 448.16"),
    ("soft_string_torque_drag", "5 kN.m", "5 kN"),
    ("well_path", "per 30 m", "per 31 m"),
    ("weather_window", "1, 1, 2.5, 1, 1.5, 1, 1 and 3 m", "1, 1, 1, 2.5, 1.5, 1, 1 and 3 m"),
    ("scatter_workability", "limits of 1, 2 and 1.5 m", "limits of 1, 1.5 and 2 m"),
])
def test_page_text_accepts_only_matching_claims(tmp_path, name, before, after):
    sandbox(tmp_path, name)
    page = tmp_path / f"docs/mcp/tools/{name}.md"
    text = page.read_text(encoding="utf-8")
    assert before in text
    page.write_text(text.replace(before, after), encoding="utf-8")
    result = run(name, root=tmp_path)
    assert result.returncode == 1
    assert "| Page text | FAIL |" in result.stdout
    assert "| Page examples | PASS |" in result.stdout


@pytest.mark.parametrize("unit", ["in", "min", "h", "lbf", "kip", "psi", "ksi"])
def test_prompt_unit_outside_schema(unit):
    facts = {"schema": {"$.depth": {"unit": "m"}}, "ports": []}
    with pytest.raises(ValueError, match="prompt gives"):
        tool_check.check_text("wave", f"# `wave`\n> 20 {unit}", [{"args": {"depth": 20}}], facts)


def test_named_quantity_rejects_invalid_inputs():
    np = pytest.importorskip("numpy")
    match = re.search(rf"({tool_check.NUMBER}) (MW)", "10 MW load step")
    args = {"step_load_mw": 10}
    schema = {"$.step_load_mw": {"unit": "MW", "description": "Load step [MW]"}}
    valid = [match, "MW", 10, args, schema]
    tool_check.check_named_quantity(*valid)
    for invalid in ("oops!", True, np.bool_(True), np.ma.masked, np.int32(10), None, float("nan"),
                    timedelta(seconds=1), datetime(2026, 1, 1), np.timedelta64(1, "s"),
                    np.datetime64("2026-01-01"), 1j, np.complex128(1)):
        for index in range(len(valid)):
            inputs = valid.copy()
            inputs[index] = invalid
            with pytest.raises(ValueError):
                tool_check.check_named_quantity(*inputs)
        with pytest.raises(ValueError):
            tool_check.check_named_quantity(match, "MW", 10, {"step_load_mw": invalid}, schema)


def test_leading_decimal_quantities():
    assert tool_check.numbers(".20 m, −.5 s, +.25e2 mm") == [0.2, -0.5, 25]
    facts = {"schema": {"$.depth": {"unit": "m"}, "$.period": {"unit": "s"}}, "ports": []}
    examples = [{"args": {"depth": 0.2, "period": 10}}]
    tool_check.check_text("wave", "# `wave`\n> 10 s in .20 m", examples, facts)
    with pytest.raises(ValueError, match="prompt gives"):
        tool_check.check_text("wave", "# `wave`\n> .20 s in 10 m", examples, facts)


@pytest.mark.parametrize("args", [{}, {"depth": [None, None]}, {"depth": [1, None]}])
def test_required_numeric_column(args):
    schema = {"$": {"required": ["depth"]}, "$.depth": {"type": "array", "unit": "m"},
              "$.depth[]": {"type": "number"}}
    with pytest.raises(ValueError):
        tool_check.check_text("wave", "# `wave`\n> What depth?", [{"args": args}], {"schema": schema, "ports": []})


@pytest.mark.parametrize("invalid", [None, "1oops"])
def test_numeric_column_with_inherited_unit(invalid):
    facts = {"schema": {"$.depth": {"unit": "m"}}, "ports": []}
    with pytest.raises(ValueError, match="finite number"):
        tool_check.check_text("wave", "# `wave`\n> 1 m", [{"args": {"depth": [1, invalid]}}], facts)


@pytest.mark.parametrize("invalid", [True, 1 + 0j])
def test_numeric_default_requires_a_json_number(invalid):
    facts = {"schema": {"$.factor": {"default": invalid}}, "ports": []}
    with pytest.raises(ValueError, match="finite number"):
        tool_check.check_text("wave", "# `wave`\n`factor` defaults to 1.\n> Check", [{"args": {}}], facts)


@pytest.mark.parametrize("invalid", [
    True, None, float("nan"), float("inf"), 1j, timedelta(seconds=1), datetime(2026, 1, 1), "1 m",
])
def test_numeric_field_cannot_hide_behind_another_value(invalid):
    facts = {"schema": {"$.depth": {"type": "number", "unit": "m"}}, "ports": []}
    with pytest.raises(ValueError, match="finite number"):
        tool_check.check_text("wave", "# `wave`\n> 1", [{"args": {"depth": invalid, "other": 1}}], facts)


def test_only_json_numbers_in_numeric_fields_and_defaults():
    np = pytest.importorskip("numpy")
    for value in (np.int32(1), np.bool_(True), np.ma.masked, np.float64("nan"),
                  np.timedelta64(1, "s"), np.datetime64("2026-01-01"), np.complex128(1)):
        schema = {"$.depth": {"type": "number"}, "$.factor": {"default": value}}
        facts = {"schema": schema, "ports": []}
        with pytest.raises(ValueError, match="finite number"):
            tool_check.check_text("wave", "# `wave`\n> 1", [{"args": {"depth": value, "n": 1}}], facts)
        with pytest.raises(ValueError, match="finite number"):
            tool_check.check_text("wave", "# `wave`\n`factor` defaults to 1.\n> Check", [{"args": {}}], facts)


@pytest.mark.parametrize("name,parity", [
    ("box_hydro_coefficients", "Digitalmodel parity | PASS"),
    ("scatter_workability", "Digitalmodel parity | PASS"),
    ("write_report", "Digitalmodel parity | N/A"),
    ("sn_fatigue_life", "Digitalmodel parity | PASS"),
    ("find_tool", "Digitalmodel parity | N/A | No engine"),
    ("code_values_needed", "Digitalmodel parity | N/A | Lists fields"),
    ("pipeline_wall_check", "Digitalmodel parity | N/A | Workflow"),
    ("cash_flow_value", "worldenergydata parity | PASS"),
    ("asset_class_value_anchor", "assethold parity | PASS"),
])
def test_released_tool_contract(name, parity):
    result = run(name)
    assert result.returncode == 0, result.stdout
    assert "| Field descriptions | PASS |" in result.stdout
    assert f"| {parity}" in result.stdout


def test_unit_values_domain():
    schema = {"$.a_m": {"unit": "m"}, "$.flag": {"unit": "m"}, "$.rows": {"unit": "kN"},
              "$.rows[]": {}, "$.name": {"unit": "m"}, "$.none": {}, "$.blank": {"unit": " "}}
    args = {"a_m": 2.5, "flag": True, "rows": [1, [3]], "name": "20", "none": 4, "blank": 5,
            "unknown": 6, "missing": None}
    assert list(tool_check.unit_values(args, schema)) == [("m", 2.5), ("kN", 1), ("kN", 3)]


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


SERIES = {"$.hs": {"type": "array", "unit": "m"}, "$.hs[]": {"type": "number"}, "$.n": {"type": "integer"}}


@pytest.mark.parametrize("prompt,args", [
    ("> Hs 1, 2 and 3 m", {"hs": [1, 2, 3]}),
    ("> Hs 1, 1 and 2.5 m", {"hs": [1, 1, 2.5]}),
    ("> 3 steps, then 1 and 2 m", {"hs": [1, 2], "n": 3}),
    ("> 1, 2 and 3 m as three steps", {"hs": [1, 2, 3], "n": 3}),
])
def test_listed_series_in_order(prompt, args):
    tool_check.check_text("wave", "# `wave`\n" + prompt, [{"args": args}], {"schema": SERIES, "ports": []})


@pytest.mark.parametrize("prompt,args", [
    ("> Hs 1, 3 and 2 m", {"hs": [1, 2, 3]}),
    ("> Hs 2 and 1 m", {"hs": [1, 2]}),
    ("> Hs 1, 1, 1, 2.5 and 1.5 m", {"hs": [1, 1, 2.5, 1, 1.5]}),
    ("> Hs 3, 2 and 1 m over 3 steps", {"hs": [1, 2, 3], "n": 3}),
])
def test_reordered_series_fails(prompt, args):
    with pytest.raises(ValueError, match="different order"):
        tool_check.check_text("wave", "# `wave`\n" + prompt, [{"args": args}], {"schema": SERIES, "ports": []})


@pytest.mark.parametrize("invalid", [float("nan"), True, None, timedelta(seconds=1), datetime(2026, 1, 1), 1j, "2"])
def test_series_items_must_be_json_numbers(invalid):
    facts = {"schema": SERIES, "ports": []}
    with pytest.raises(ValueError, match="finite number"):
        tool_check.check_text("wave", "# `wave`\n> Hs 1 and 2 m", [{"args": {"hs": [1, invalid]}}], facts)


def test_series_items_refuse_numpy_values():
    np = pytest.importorskip("numpy")
    facts = {"schema": SERIES, "ports": []}
    for value in (np.int32(2), np.bool_(True), np.ma.masked, np.float64("nan"),
                  np.timedelta64(1, "s"), np.datetime64("2026-01-01"), np.complex128(1)):
        with pytest.raises(ValueError, match="finite number"):
            tool_check.check_text("wave", "# `wave`\n> Hs 1 and 2 m", [{"args": {"hs": [1, value]}}], facts)
