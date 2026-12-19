"""Generate MCP parity expected values from the digitalmodel Python engine.

Reads the case inputs and per-output tolerances in scripts/mcp-parity/cases.json,
runs each case through the digitalmodel function that the Node tool ports
(``portedFrom`` in mcp-server/tools/*.js), and writes
tests/parity/mcp-parity.json with the expected values and the digitalmodel
commit they came from.

Each adapter below passes the tool arguments to digitalmodel and renames the
returned fields to the Node result keys. Unit conversions are marked ``unit:``.
An adapter does no other arithmetic, so every expected value is a number that
digitalmodel itself computed. Outputs the Node tool computes on its own (for
example D/t, masses per metre, the decline forecast table) are not compared.

Usage, from the aceengineer-website root, with a clean digitalmodel checkout of
GitHub main:

    uv run --project ../digitalmodel --python 3.12 \
        python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel

The script refuses a dirty checkout. It records ``git rev-parse HEAD`` of the
checkout and whether that commit equals ``origin/main`` at generation time.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import re
import subprocess
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASES = ROOT / "scripts" / "mcp-parity" / "cases.json"
OUT = ROOT / "tests" / "parity" / "mcp-parity.json"


# ---------------------------------------------------------------------------
# Adapters: tool arguments -> digitalmodel call -> Node result keys
# ---------------------------------------------------------------------------


def sn_fatigue_life(a):
    from digitalmodel.fatigue.weld_fatigue_quickcheck import (
        StressBin,
        weld_fatigue_quickcheck,
    )

    r = weld_fatigue_quickcheck(
        [StressBin(b["stress_range_mpa"], b["cycles"]) for b in a["stress_histogram"]],
        a["detail_class"],
        environment=a["environment"],
        thickness_mm=a["thickness_mm"],
        design_life_years=a["design_life_years"],
        block_years=a["histogram_period_years"],
        allowable_damage=a["allowable_damage"],
    )
    # The Node tool lists only occupied bins; digitalmodel returns the same rows.
    occupied = r.bins[r.bins["cycles"] > 0]
    return {
        "pass_fail": r.pass_fail,
        "miner_damage_over_design_life": r.total_damage,
        "allowable_damage": r.allowable_damage,
        "bins": [
            {
                "thickness_corrected_stress_range_mpa": x.applied_stress_range,
                "allowable_cycles": x.allowable_cycles,
                "damage_per_histogram_period": x.damage,
            }
            for x in occupied.itertuples()
        ],
    }


def weather_window(a):
    from digitalmodel.weather_window.workflow import assess_weather_window

    r = assess_weather_window(
        a["hs_series_m"],
        a["hs_limit_m"],
        a["required_duration_hours"],
        a["time_step_hours"],
        a.get("required_workability_pct"),
    )
    return {
        "pass_fail": str(r["screening_status"]).upper(),
        "operation_fits_a_window": r["operation_fits_window"],
        "workability_pct": r["workability_pct"],
        "calm_hours_pct": r["calm_hours_pct"],
        "workability_basis": r["workability_basis"],
        "record_hours": r["record_hours"],
        "number_of_windows": r["num_windows"],
        "number_of_windows_long_enough": r["num_viable_windows"],
        "longest_window_hours": r["longest_window_hours"],
        "mean_window_hours": r["mean_window_hours"],
        "p10_window_hours": r["p10_window_hours"],
        "p90_window_hours": r["p90_window_hours"],
    }


def cathodic_protection_anode_design(a):
    from digitalmodel.cathodic_protection.anode_sizing import (
        AnodeSizingInput,
        AnodeType,
        design_cp_system,
    )
    from digitalmodel.cathodic_protection.b401_tables import (
        AnodeEnvironment,
        AnodeMaterial,
        anode_capacity,
        design_driving_voltage,
    )

    def v(x):
        return float(getattr(x, "value", x))

    ed = a["b401_edition"]
    cap = v(anode_capacity(AnodeMaterial.ALUMINIUM, AnodeEnvironment.SEAWATER, ed))
    volt = v(design_driving_voltage(AnodeMaterial.ALUMINIUM, ed))
    flush = a["anode_type"] == "flush_mount"
    inp = AnodeSizingInput(
        surface_area_m2=a["surface_area_m2"],
        coating_breakdown_factor=a["mean_coating_breakdown_factor"],
        current_density_mA_m2=a["mean_current_density_ma_m2"],
        initial_breakdown_factor=a["initial_coating_breakdown_factor"],
        final_breakdown_factor=a["final_coating_breakdown_factor"],
        initial_current_density_mA_m2=a["initial_current_density_ma_m2"],
        final_current_density_mA_m2=a["final_current_density_ma_m2"],
        design_life_years=a["design_life_years"],
        anode_type=AnodeType(a["anode_type"]),
        anode_length_m=a["anode_length_m"],
        # digitalmodel requires a radius for every type; for flush-mount anodes
        # it is not used by the resistance formula, so half the width is passed.
        anode_radius_m=a["anode_width_m"] / 2 if flush else a["anode_equivalent_radius_m"],
        anode_width_m=a.get("anode_width_m"),
        anode_thickness_m=a.get("anode_thickness_m"),
        anode_net_mass_kg=a["anode_net_mass_kg"],
        resistivity_ohm_m=a["seawater_resistivity_ohm_m"],
        anode_capacity_Ah_kg=cap,
        utilization_factor=a["anode_utilisation_factor"],
        driving_voltage_V=volt,
    )
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        r = design_cp_system(inp, edition=ed)
    return {
        "number_of_anodes": r.number_of_anodes,
        "governing_case": r.governing_case,
        "number_of_anodes_by_case": {
            "mass": r.number_of_anodes_mass,
            "initial_current": r.number_of_anodes_initial,
            "final_current": r.number_of_anodes_final,
        },
        "required_total_net_anode_mass_kg": r.total_anode_mass_kg,
        "current_demand_a": {
            "initial": r.initial_current_demand_A,
            "mean": r.current_demand_A,
            "final": r.final_current_demand_A,
        },
        "one_anode": {
            "initial_resistance_ohm": r.anode_resistance_ohm,
            "initial_current_output_a": r.anode_current_output_A,
            "final_resistance_ohm": r.final_anode_resistance_ohm,
            "final_current_output_a": r.final_anode_current_output_A,
        },
        "anode_capacity_ah_per_kg": cap,
        "design_driving_voltage_v": r.driving_voltage_V,
        "standard": r.standard,
    }


def decline_and_eur(a):
    from datetime import datetime

    from digitalmodel.marine_ops.reservoir.modeling import (
        ProductionData,
        ProductionForecast,
    )

    rates = a["monthly_oil_rate_bopd"]
    y0, m0 = map(int, a["first_month"].split("-"))
    start = y0 * 12 + m0 - 1
    pf = ProductionForecast()
    pf.add_production_data(
        [
            ProductionData("w", datetime((start + i) // 12, (start + i) % 12 + 1, 1), oil_rate=q)
            for i, q in enumerate(rates)
        ]
    )
    p = pf.arps_decline_analysis(a["model"])
    r2 = p.get("r_squared")
    return {
        "initial_rate_qi_bopd": float(p["initial_rate"]),
        # unit: digitalmodel returns a nominal decline per day; the tool reports per year.
        "nominal_decline_di_per_year": float(p["decline_rate"]) * 365.25,
        "b_exponent": float(p["hyperbolic_exponent"]),
        "r_squared": None if r2 is None else float(r2),
    }


def pipe_burst(a):
    # pipeline_pressure must be imported first (circular import on main, see #282).
    import digitalmodel.subsea.pipeline.pipeline_pressure  # noqa: F401
    from digitalmodel.subsea.pipeline.pipeline_pressure import PipeMaterial
    from digitalmodel.subsea.pipeline.pipeline_pressure_workflow import api_burst_pressure

    p = api_burst_pressure(
        a["outside_diameter_m"],
        a["wall_thickness_m"],
        PipeMaterial("x", a["smys_mpa"], a["smts_mpa"]),
    )
    return {"burst_pressure_mpa": p}


def pipe_collapse(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_collapse_pressure,
        api_elastic_collapse_pressure,
    )

    d, t = a["outside_diameter_m"], a["wall_thickness_m"]
    e, nu = a["youngs_modulus_mpa"], a["poisson_ratio"]
    return {
        "collapse_pressure_mpa": api_collapse_pressure(d, t, a["smys_mpa"], e, nu),
        "elastic_collapse_pressure_mpa": api_elastic_collapse_pressure(d, t, e, nu),
    }


def corrosion_capacity(a):
    from digitalmodel.asset_integrity.dnv_rp_f101 import dnv_f101_single_defect

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        r = dnv_f101_single_defect(
            a["outside_diameter_in"],
            a["wall_thickness_in"],
            a["defect_depth_in"],
            a["defect_length_in"],
            a["smts_psi"],
        )
    return {
        "capacity_pressure_psi": r.capacity_pressure_psi,
        "intact_pressure_psi": r.intact_pressure_psi,
        "d_over_t": r.d_over_t,
        "Q": r.Q,
    }


def submerged_pipe_weight(a):
    from digitalmodel.subsea.on_bottom_stability.dnv_rp_f109 import (
        submerged_weight_per_meter,
    )

    w = submerged_weight_per_meter(
        a["outside_diameter_m"],
        a["wall_thickness_m"],
        a["steel_density_kg_m3"],
        a["coating_density_kg_m3"],
        a["coating_thickness_m"],
        a["contents_density_kg_m3"],
        a["water_density_kg_m3"],
    )
    return {"submerged_weight_n_per_m": w}


def morison_pipe_loads(a):
    from digitalmodel.subsea.on_bottom_stability.simplified import hydrodynamic_loads

    r = hydrodynamic_loads(
        a["coated_diameter_m"],
        a["water_velocity_m_s"],
        a["water_acceleration_m_s2"],
        a["water_density_kg_m3"],
        a["cd"],
        a["cm"],
        a["cl"],
    )
    return {
        "drag_n_per_m": r.drag_n_per_m,
        "inertia_n_per_m": r.inertia_n_per_m,
        "total_horizontal_n_per_m": r.total_horizontal_n_per_m,
        "lift_n_per_m": r.lift_n_per_m,
    }


def mooring_catenary(a):
    from digitalmodel.subsea.mooring_analysis.catenary import CatenaryAnalyzer
    from digitalmodel.subsea.mooring_analysis.models import LineType, MooringLineProperties

    # diameter, MBL and EA do not enter the inextensible solution; 1.0 is a placeholder.
    line = MooringLineProperties(
        line_type=list(LineType)[0],
        length=a["length"],
        diameter=1.0,
        mbl=1.0,
        weight_water=a["weight"],
        ea=1.0,
    )
    r = CatenaryAnalyzer(water_depth=a["height"]).solve_catenary(line, a["H"], a["height"])
    return {
        "horizontal_tension_kn": float(r.horizontal_tension),
        "fairlead_tension_kn": float(r.fairlead_tension),
        "touchdown_tension_kn": float(r.touchdown_tension),
        "arc_length_m": float(r.arc_length),
        "horizontal_distance_m": float(r.horizontal_distance),
        "fairlead_angle_deg": float(r.fairlead_angle),
        "catenary_parameter_m": float(r.catenary_parameter),
        "grounded_length_m": float(r.grounded_length),
        "vertical_height_m": float(r.vertical_height),
    }


def scatter_workability(a):
    import numpy as np
    from digitalmodel.marine_ops.installation.models import OperabilityResult
    from digitalmodel.marine_ops.installation.operability import weather_window_operability

    lim = a["limits"]
    if isinstance(lim, (int, float)):
        op = OperabilityResult(float(lim), np.array([]), "", 0.0, {})
    elif isinstance(lim, list):
        op = OperabilityResult(0.0, np.array(lim, float), "", 0.0, {"tp_range_s": np.array(a["Tp"], float)})
    else:
        op = OperabilityResult(
            0.0, np.array(lim["Hs"], float), "", 0.0, {"tp_range_s": np.array(lim["Tp"], float)}
        )
    pct = weather_window_operability(
        op, np.array(a["Hs"], float), np.array(a["Tp"], float), np.array(a["counts"], float)
    )
    return {"operability_pct": float(pct)}


def stability_weight(a):
    from digitalmodel.subsea.on_bottom_stability.dnv_rp_f109 import absolute_stability_margin

    m = absolute_stability_margin(
        a["submerged_weight_n_per_m"],
        a["horizontal_peak_n_per_m"],
        a["lift_peak_n_per_m"],
        a["mu_soil"],
        a["gamma_sc"],
        F_R_N_m=a.get("passive_resistance_n_per_m", 0.0),
        passive_resistance_basis=a.get("passive_resistance_basis"),
    )
    return {k.replace("_N_m", "_n_per_m"): v for k, v in m._asdict().items()}


def sling_tension(a):
    from digitalmodel.specialized.rigging.statics import calculate_two_leg_sling_forces

    r = calculate_two_leg_sling_forces(a["load_kn"], a["angle_from_vertical_deg"])
    # digitalmodel keeps the input force unit, so kN in gives kN out.
    return {
        "tension_per_leg_kn": r.tension_per_leg,
        "vertical_force_per_leg_kn": r.vertical_force_per_leg,
        "left_horizontal_force_kn": r.left_horizontal_force,
        "right_horizontal_force_kn": r.right_horizontal_force,
    }


def propagating_buckle(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_propagating_buckle_pressure,
        api_transition_water_depth,
        api_water_pressure,
    )

    d, t, smys = a["outside_diameter_m"], a["wall_thickness_m"], a["smys_mpa"]
    rho = a.get("seawater_density_kg_m3", 1025.0)
    out = {
        "propagating_buckle_pressure_mpa": api_propagating_buckle_pressure(d, t, smys),
        "transition_water_depth_m": api_transition_water_depth(d, t, smys, rho_sw=rho),
    }
    if "water_depth_m" in a:
        out["external_pressure_mpa"] = api_water_pressure(a["water_depth_m"], rho_sw=rho)
    return out


def current_drag(a):
    from digitalmodel.current_loads.codes import dnv_cd_steady
    from digitalmodel.current_loads.loads import drag_per_metre, reynolds_number

    speed, diameter = a["current_speed_m_s"], a["diameter_m"]
    cd = a["drag_coefficient"] if "drag_coefficient" in a else dnv_cd_steady(a["roughness_ratio"])
    rho = {"rho": a["water_density_kg_m3"]} if "water_density_kg_m3" in a else {}
    nu = {"nu": a["kinematic_viscosity_m2_s"]} if "kinematic_viscosity_m2_s" in a else {}
    return {
        "drag_n_per_m": drag_per_metre(speed, diameter, cd, **rho),
        "drag_coefficient": cd,
        "reynolds_number": reynolds_number(speed, diameter, **nu),
    }


def tank_sloshing_period(a):
    from digitalmodel.hydrodynamics.sloshing import api650_convective_period

    return {"convective_period_s": api650_convective_period(a["tank_diameter_m"], a["liquid_height_m"])}


def wind_lcoe(a):
    from digitalmodel.wind_energy.costing import lcoe_fcr

    return {"lcoe_usd_per_mwh": lcoe_fcr(
        a["capex_usd_per_kw"], a["opex_usd_per_kw_yr"], a["net_energy_mwh_per_mw_yr"],
        a["fixed_charge_rate_percent"] / 100)}  # unit: percent to fraction


def towline_load(a):
    from digitalmodel.marine_operations.towing import TowEquipment, check_towing_gear
    from digitalmodel.tug.constants import GRAVITY_M_S2

    tf = 1000 * GRAVITY_M_S2  # unit: tonnes-force to newtons
    bp = a["continuous_bollard_pull_t"] * tf
    selected = a.get("selected_mbl_t")
    # Efficiency and leg capacity do not enter the returned outputs; without a chosen line, towline_ok is dropped.
    r = check_towing_gear(
        TowEquipment(bp, 1.0, (selected or 1.0) * tf, 1.0),
        benign_area=a["towing_area"] == "benign",
    )
    out = {
        "required_towline_mbl_t": r.required_mbl_n / tf,
        "required_bridle_leg_ulc_t": r.required_leg_ulc_n / tf,
    }
    if selected is not None:
        out["towline_strong_enough"] = r.towline_ok
    return out


ADAPTERS = {f.__name__: f for f in (
    sn_fatigue_life, weather_window, cathodic_protection_anode_design, decline_and_eur,
    pipe_burst, pipe_collapse, corrosion_capacity, submerged_pipe_weight,
    morison_pipe_loads, mooring_catenary, scatter_workability, stability_weight,
    sling_tension, propagating_buckle, current_drag, tank_sloshing_period,
    wind_lcoe, towline_load,
)}


# ---------------------------------------------------------------------------
# Flattening and output
# ---------------------------------------------------------------------------


def leaves(obj, path=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from leaves(v, f"{path}.{k}" if path else k)
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            yield from leaves(v, f"{path}[{i}]")
    else:
        if hasattr(obj, "item"):  # numpy scalar
            obj = obj.item()
        if isinstance(obj, bool) or obj is None or isinstance(obj, (str, int)):
            yield path, obj
        elif isinstance(obj, float):
            if not math.isfinite(obj):
                raise ValueError(f"non-finite value at {path}")
            yield path, obj
        else:
            yield path, str(obj)


def pattern(path):
    return re.sub(r"\[\d+\]", "[]", path)


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout.strip()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--digitalmodel", required=True, type=Path, help="digitalmodel checkout")
    ap.add_argument("--allow-dirty", action="store_true", help="for local experiments only")
    args = ap.parse_args(argv)

    repo = args.digitalmodel.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no") and not args.allow_dirty:
        sys.exit("digitalmodel checkout has local changes; use a clean checkout of main")
    commit = git(repo, "rev-parse", "HEAD")
    try:
        origin_main = git(repo, "rev-parse", "origin/main")
    except subprocess.CalledProcessError:
        origin_main = None

    import digitalmodel

    pkg = Path(digitalmodel.__file__).resolve()
    if repo not in pkg.parents:
        sys.exit(f"imported digitalmodel from {pkg}, not from {repo}")

    spec = json.loads(CASES.read_text())
    tools = {}
    for tool, entry in spec["tools"].items():
        adapter = ADAPTERS[tool]
        outputs = entry["outputs"]
        cases = []
        for case in entry["cases"]:
            got = dict(leaves(adapter(case["arguments"])))
            unknown = sorted({pattern(p) for p in got} - set(outputs))
            if unknown:
                sys.exit(f"{tool}: adapter returned outputs without a tolerance: {unknown}")
            cases.append({"label": case["label"], "arguments": case["arguments"], "expected": got})
        tools[tool] = {
            "ported_from": entry["ported_from"],
            "outputs": outputs,
            "cases": cases,
        }

    doc = {
        "about": spec["about"],
        "digitalmodel": {
            "repository": "https://github.com/vamseeachanta/digitalmodel",
            "commit": commit,
            "commit_is_origin_main": commit == origin_main,
            "generated": dt.date.today().isoformat(),
            "python": sys.version.split()[0],
        },
        "generator": "scripts/mcp-parity/generate.py",
        "not_compared": spec["not_compared"],
        "known_drift": spec.get("known_drift", {}),
        "tools": tools,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    n = sum(len(t["cases"]) for t in tools.values())
    print(f"wrote {OUT.relative_to(ROOT)}: {len(tools)} tools, {n} cases, digitalmodel {commit[:12]}")


if __name__ == "__main__":
    main()
