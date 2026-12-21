"""Build the MCP sensitivity snapshot from digitalmodel #5513 and #5517."""

import argparse
import csv
import io
import json
import math
import subprocess
from pathlib import Path

import yaml

# #5517 includes the map from #5513. Read both at the same revision.
REVISION = "82404f9165e3d175006a1b5ce7499082b994ddea"
OUTPUT = Path(__file__).resolve().parents[2] / "mcp-server" / "data" / "sensitivity.json"
STEPS = {-10, -4, -3, -2, -1, 1, 2, 3, 4, 10}

# Short descriptions of the drivers and reasons in sensitivity-map.yaml.
# Keep coupled inputs together where the map gives a ratio or competing loads.
CLASS_DRIVERS = {
    "pipe_burst": "wall thickness relative to outside diameter",
    "pipe_pressure_containment_dnv": "effective wall thickness after tolerance and corrosion",
    "pipe_wall_thickness": "design pressure",
    "pipe_collapse": "wall thickness relative to outside diameter",
    "ovality_collapse": "initial ovality",
    "propagating_buckle": "wall thickness relative to outside diameter",
    "pipe_bending_external_pressure": "bending strain and net external pressure",
    "pipe_combined_loading": "net internal pressure and effective tension",
    "slay_strain": "bend radius",
    "corrosion_capacity": "defect depth relative to wall thickness",
    "thermal_growth": "temperature change",
    "submerged_pipe_weight": "wall thickness at fixed outside diameter",
    "morison_pipe_loads": "water velocity for drag and acceleration for inertia",
    "current_drag": "current speed",
    "seabed_pressure": "water column height",
    "wave_number": "wave period",
    "tank_sloshing_period": "liquid depth relative to tank diameter",
    "mooring_catenary": "horizontal tension relative to submerged weight per length",
    "pile_axial_capacity_clay": "undrained shear strength",
    "berthing_energy": "normal approach speed",
    "bollard_pull_required": "tug efficiency at fixed environmental loads",
    "towline_load": "continuous bollard pull",
    "snapback_energy": "line load",
    "sling_tension": "sling angle from vertical",
    "cost_escalation_factor": "base and target years",
    "cost_scope_crosscheck": "development type for peer selection",
    "wind_lcoe": "net annual energy yield",
}


def read_sweep(table: str) -> dict:
    """Rank each input by its largest absolute primary change across all steps."""
    curves = {}
    metric = None
    for row in csv.DictReader(io.StringIO(table)):
        case, field = row["case"], row["input"]
        if not case or not field or not row["metric"] or metric not in (None, row["metric"]):
            raise ValueError("Missing input, case or inconsistent primary metric")
        metric = row["metric"]
        steps = curves.setdefault(case, {}).setdefault(field, {})
        step, change = int(row["input_change_pct"]), float(row["result_change_pct"])
        if step in steps or not math.isfinite(change):
            raise ValueError(f"Invalid or duplicate change for {case}/{field} at {step}%")
        steps[step] = change
    if not curves:
        raise ValueError("Empty sweep")

    cases = {}
    for case, fields in curves.items():
        if any(steps.keys() != STEPS for steps in fields.values()):
            raise ValueError(f"Incomplete sweep for {case}")
        peaks = {field: max(map(abs, steps.values())) for field, steps in fields.items()}
        peak = max(peaks.values())
        # Match scripts/sensitivity/sweep.py::leaders, including ties.
        cases[case] = {
            field: [round(steps[-10], 2), round(steps[10], 2)]
            for field, steps in fields.items()
            if math.isclose(peaks[field], peak, abs_tol=1e-8)
        }
    return {"metric": metric.split(" (")[0], "cases": cases}


def build(repo: Path) -> dict:
    def source(path):
        return subprocess.check_output(
            ["git", "-C", str(repo), "show", f"{REVISION}:docs/domains/{path}"], encoding="utf-8"
        )

    tools = yaml.safe_load(source("sensitivity-map.yaml"))["tools"]
    classes = {name for name, tool in tools.items() if tool["sensitivity"] == "class"}
    if classes != CLASS_DRIVERS.keys():
        raise ValueError(f"Review class drivers for {sorted(classes ^ CLASS_DRIVERS.keys())}")

    sweeps = {}
    for name, tool in tools.items():
        if name in classes:
            continue
        if tool["sensitivity"] != "full_sweep":
            raise ValueError(f"Unknown sensitivity mode for {name}")
        sweeps[name] = read_sweep(source(f"sensitivity/{name}.csv"))
    return {"digitalmodel_revision": REVISION, "class_drivers": CLASS_DRIVERS, "sweeps": sweeps}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--digitalmodel", type=Path, default=Path("../digitalmodel"))
    parser.add_argument("--check", action="store_true", help="Fail if the committed snapshot differs")
    args = parser.parse_args()
    text = json.dumps(build(args.digitalmodel), ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("Sensitivity snapshot is out of date")
    else:
        OUTPUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
