"""The MCP sweep catches a wrong value and an input only digitalmodel refuses (#365).

The engine is replaced by a stub, so these tests need Node but not digitalmodel.
"""

import json
import math
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "mcp-parity"))

import sweep  # noqa: E402

TOOLS = sweep.load_tools()


@pytest.mark.parametrize("changes", [
    dict(displacement_volume_m3=53792, midship_coefficient=1, waterplane_coefficient=0.9, lcb_aft_percent_lwl=-8),
    dict(displacement_volume_m3=20500, midship_coefficient=1, lcb_aft_percent_lwl=55 / 6),
    dict(displacement_volume_m3=15707.592, midship_coefficient=0.939, lcb_aft_percent_lwl=149 / 153),
    dict(length_waterline_m=88, beam_m=20, draft_m=5, draft_forward_m=5, displacement_volume_m3=8242.96,
         midship_coefficient=0.986, lcb_aft_percent_lwl=0, bulb_centre_height_m=0, bulb_transverse_area_m2=0),
])
def test_holtrop_adapter_refuses_singular_hull_before_calling_engine(changes, monkeypatch):
    def unexpected_call(**kwargs):
        pytest.fail("singular hull reached the engine")

    monkeypatch.setitem(sys.modules, "digitalmodel.naval_architecture.holtrop_mennen",
                        SimpleNamespace(hull_resistance_holtrop=unexpected_call))
    tool = "hull_resistance_holtrop"
    args = TOOLS[tool]["cases"][0]["arguments"]
    with pytest.raises(ValueError, match="singular"):
        sweep.Adapters()[tool]({**args, **changes})


def test_cover_adapter_compares_rock_status_without_engine_only_model_details(monkeypatch):
    def engine(**kwargs):
        return {
            "quantities_per_km_m3": {},
            "uplift_shear_resistance": {
                "model": "rock", "status": "not established", "reason": "outside the model",
                "basis": "rock", "h_over_d": 0.6, "particle_size_mm": None,
                "particle_size_range_mm": [25, 75], "layer": "fill",
            },
        }

    monkeypatch.setitem(sys.modules, "digitalmodel.common.validate", SimpleNamespace(finite=lambda key, v: float(v)))
    monkeypatch.setitem(sys.modules, "digitalmodel.subsea.pipeline.cover_screen",
                        SimpleNamespace(buried_pipe_cover_screen=engine))
    tool = "buried_pipe_cover_screen"
    args = TOOLS[tool]["cases"][4]["arguments"]
    layer = {**args["layers"][0], "name": "fill", "material": "rock"}
    out = sweep.Adapters()[tool]({**args, "layers": [layer]})
    assert out["uplift_shear_resistance"] == {"status": "not established"}
    with pytest.raises(ValueError, match="name"):
        sweep.Adapters()[tool]({**args, "layers": [{**layer, "name": None}]})


def sample(tool, calls=60, seed=1):
    out = subprocess.run(
        ["node", str(ROOT / "scripts/mcp-parity/sweep.js"), "--tool", tool, "--calls", str(calls), "--seed", str(seed)],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return [json.loads(line) for line in out.splitlines()]


def burst(a, factor=0.90):
    """API RP 1111 (2009) 4.3.1, equations (4) and (5), written out by hand."""
    d, t = a["outside_diameter_m"], a["wall_thickness_m"]
    strength = a["smys_mpa"] + a["smts_mpa"]
    if d / t <= 15:
        return {"burst_pressure_mpa": 0.45 * strength * math.log(d / (d - 2 * t))}
    return {"burst_pressure_mpa": factor * strength * t / (d - t)}


@pytest.fixture(scope="module")
def rows():
    return sample("pipe_burst")


def test_matching_engine_passes(rows):
    counts, failures = sweep.compare(rows, {"pipe_burst": burst}, TOOLS)
    assert failures == []
    assert counts["pipe_burst"]["same"] >= 20
    d_over_t = [r["arguments"]["outside_diameter_m"] / r["arguments"]["wall_thickness_m"] for r in rows if r["result"]]
    assert min(d_over_t) < 15 < max(d_over_t), "the sample must reach both burst formulas"


def test_wrong_coefficient_in_one_branch_is_caught(rows):
    adapter = {"pipe_burst": lambda a: burst(a, factor=0.90 * 1.001)}
    counts, failures = sweep.compare(rows, adapter, TOOLS)
    assert counts["pipe_burst"]["differs"] > 0
    assert "burst_pressure_mpa" in failures[0]


def test_sweep_uses_sampled_loads_for_moment_closure():
    tool = "lateral_pile_response"
    row = next(r for r in sample(tool, calls=4) if r["result"])
    args = row["arguments"]
    scale = abs(args["head_shear_kn"]) * args["embedded_length_m"]
    field = "moment_balance_kn_m"
    reference = row["result"][field]
    adapter = {tool: lambda _: {field: reference}}
    row["result"][field] = reference + 0.9e-9 * scale
    assert sweep.compare([row], adapter, TOOLS)[1] == []
    row["result"][field] = reference + 1e-3 * scale
    assert field in sweep.compare([row], adapter, TOOLS)[1][0]


def test_sweep_checks_rotation_closure_when_adapter_omits_it():
    tool = "stress_joint_profile"
    row = next(r for r in sample(tool, calls=5) if r["result"])
    adapter = {tool: lambda _: {"nodes": 306}}
    assert sweep.compare([row], adapter, TOOLS)[1] == []
    row["result"]["residual_deg"] = 1e-3 * row["arguments"]["theta_deg"]
    assert "residual_deg" in sweep.compare([row], adapter, TOOLS)[1][0]


def test_input_only_the_engine_refuses_is_caught(rows):
    def strict(a):
        if a["outside_diameter_m"] / a["wall_thickness_m"] > 40:
            raise ValueError("D/t above 40")
        return burst(a)

    counts, failures = sweep.compare(rows, {"pipe_burst": strict}, TOOLS)
    assert counts["pipe_burst"]["engine refuses"] > 0
    assert "D/t above 40" in failures[0]


def test_fault_in_the_engine_call_is_not_taken_for_a_refusal(rows):
    with pytest.raises(KeyError):
        sweep.compare(rows, {"pipe_burst": lambda a: a["renamed"]}, TOOLS)


def test_tool_that_answers_nothing_fails():
    row = {"tool": "pipe_burst", "arguments": {}, "refusal": "Input refused.", "failure": None, "result": None}
    _, failures = sweep.compare([row], {"pipe_burst": burst}, TOOLS)
    assert failures == ["pipe_burst: no call was answered by both sides"]


def test_failed_node_calculation_is_not_taken_for_a_refusal():
    failed = "The calculation could not be completed for these inputs."
    row = {"tool": "pipe_burst", "arguments": {}, "refusal": None, "failure": failed, "result": None}
    counts, failures = sweep.compare([row], {"pipe_burst": burst}, TOOLS)
    assert counts["pipe_burst"]["node fails"] == 1
    assert failed in failures[0]


def test_server_still_words_a_refusal_as_the_sweep_expects(rows):
    assert any(r["refusal"] for r in rows)
    assert not any(r["failure"] for r in rows)


@pytest.mark.parametrize(
    "tool, name",
    [
        ("scatter_workability", "limits"),
        ("cathodic_protection_anode_design", "anode_equivalent_radius_m"),
        ("weather_window", "required_workability_pct"),
    ],
)
def test_input_that_allows_several_types_is_sampled(tool, name):
    committed = {json.dumps(c["arguments"].get(name)) for c in TOOLS[tool]["cases"]}
    sampled = {json.dumps(r["arguments"].get(name)) for r in sample(tool)}
    assert len(sampled - committed) >= 5


def test_sample_is_repeatable(rows):
    assert sample("pipe_burst") == rows
    assert sample("pipe_burst", seed=2) != rows
