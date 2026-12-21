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
ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "mcp-server" / "data" / "sensitivity.json"
STEPS = {-10, -4, -3, -2, -1, 1, 2, 3, 4, 10}

# Pair each reviewed phrase from the map's drivers with its short MCP wording.
# A change in the underlying guidance must prompt review even if the class is unchanged.
# Keep coupled inputs together where the map gives a ratio or competing loads.
CLASS_DRIVERS = {
    "pipe_burst": ("Wall relative to OD", "wall thickness relative to outside diameter"),
    "pipe_pressure_containment_dnv": (
        "Fabrication tolerance and corrosion reduce wall",
        "effective wall thickness after tolerance and corrosion",
    ),
    "pipe_wall_thickness": ("Pressure, OD and allowance increase required wall", "design pressure"),
    "pipe_collapse": ("Wall relative to OD", "wall thickness relative to outside diameter"),
    "ovality_collapse": ("Out-of-roundness couples elastic stiffness and yield", "initial ovality"),
    "propagating_buckle": ("Wall to OD ratio", "wall thickness relative to outside diameter"),
    "pipe_bending_external_pressure": (
        "Bending strain and net external pressure",
        "bending strain and net external pressure",
    ),
    "pipe_combined_loading": (
        "Net internal pressure relative to burst and absolute tension relative to yield",
        "net internal pressure relative to burst and absolute effective tension relative to yield",
    ),
    "slay_strain": ("OD and bend radii set strain", "bend radius"),
    "corrosion_capacity": ("Depth relative to wall", "defect depth relative to wall thickness"),
    "thermal_growth": ("signed temperature change", "temperature change"),
    "submerged_pipe_weight": (
        "OD and wall set steel and contents areas",
        "wall thickness at fixed outside diameter",
    ),
    "morison_pipe_loads": (
        "Signed velocity drives quadratic drag, acceleration drives inertia",
        "water velocity for drag and acceleration for inertia",
    ),
    "current_drag": ("Speed enters quadratically", "current speed"),
    "seabed_pressure": ("Density, gravity and height multiply", "water column height"),
    "wave_number": ("Period sets frequency", "wave period"),
    "tank_sloshing_period": (
        "fill depth relative to diameter",
        "liquid depth relative to tank diameter",
    ),
    "mooring_catenary": (
        "Horizontal tension relative to submerged line weight",
        "horizontal tension relative to submerged weight per length",
    ),
    "pile_axial_capacity_clay": ("Undrained strength", "undrained shear strength"),
    "berthing_energy": ("Normal approach speed", "normal approach speed"),
    "bollard_pull_required": (
        "Efficiency divides required pull",
        "tug efficiency at fixed environmental loads",
    ),
    "towline_load": ("Continuous bollard pull", "continuous bollard pull"),
    "snapback_energy": ("load squared", "line load"),
    "sling_tension": ("inclination from vertical", "sling angle from vertical"),
    "cost_escalation_factor": ("Base and target years", "base and target years"),
    "cost_scope_crosscheck": (
        "Development type selects project peers",
        "development type for peer selection",
    ),
    "wind_lcoe": ("Net annual energy divides it", "net annual energy yield"),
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


def class_driver(name: str, drivers: str) -> str:
    phrase, label = CLASS_DRIVERS[name]
    if phrase not in drivers:
        raise ValueError(f"Review {name}: map no longer says {phrase!r}")
    return label


def build(repo: Path, *, domains: Path | None = None) -> tuple[dict, list[str]]:
    def source(path):
        if domains is not None:
            return (domains / path).read_text(encoding="utf-8")
        return subprocess.check_output(
            ["git", "-C", str(repo), "show", f"{REVISION}:docs/domains/{path}"], encoding="utf-8"
        )

    mapping = yaml.safe_load(source("sensitivity-map.yaml"))
    tools = mapping["tools"]
    classes = {name for name, tool in tools.items() if tool["sensitivity"] == "class"}
    if classes != CLASS_DRIVERS.keys():
        raise ValueError(f"Review class drivers for {sorted(classes ^ CLASS_DRIVERS.keys())}")

    drivers = {name: class_driver(name, tools[name]["drivers"]) for name in CLASS_DRIVERS}
    sweeps = {}
    for name, tool in tools.items():
        if name in classes:
            continue
        if tool["sensitivity"] != "full_sweep":
            raise ValueError(f"Unknown sensitivity mode for {name}")
        sweeps[name] = read_sweep(source(f"sensitivity/{name}.csv"))
    snapshot = {"digitalmodel_revision": REVISION, "class_drivers": drivers, "sweeps": sweeps}
    return snapshot, sorted(mapping["excluded"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sources = parser.add_mutually_exclusive_group()
    sources.add_argument("--domains", type=Path, help="Check an exported docs/domains directory")
    sources.add_argument("--digitalmodel", type=Path, default=Path("../digitalmodel"))
    parser.add_argument(
        "--check", action="store_true", help="Check the snapshot and MCP replies against the sources"
    )
    args = parser.parse_args()
    if args.domains and not args.check:
        parser.error("--domains requires --check")
    snapshot, excluded = build(args.digitalmodel, domains=args.domains)
    text = json.dumps(snapshot, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if args.check:
        result = subprocess.run(
            ["node", ROOT / "tests/js/mcp-tools/check-sensitivity.js"],
            input=json.dumps({**snapshot, "excluded": excluded}), text=True,
        )
        if result.returncode:
            raise SystemExit("Sensitivity reply differs from digitalmodel")
        if text != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("Sensitivity snapshot is out of date")
    else:
        OUTPUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
