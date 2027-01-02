"""Parity adapter for the `liquid_cooling_loop_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def liquid_cooling_loop_screen(a):
    from digitalmodel.thermal.liquid_cooling_loop import liquid_cooling_loop_screen as engine

    if a.get("coolant") == "stated":
        coolant = {"name": "stated coolant", "density_kg_m3": a["coolant_density_kg_m3"],
                   "cp_j_kgk": a["coolant_cp_j_kgk"],
                   "dynamic_viscosity_pa_s": a["coolant_viscosity_pa_s"], "source": a["coolant_source"]}
    else:
        coolant = "water"
    segments = [b["segments"] for b in a["branches"]]
    k_factors = [b["k_factor"] for b in a["branches"]]
    pump_curve = None if "pump_curve" not in a else [tuple(p) for p in a["pump_curve"]]
    r = engine(a["it_load_kw"], coolant, a["supply_temp_c"], a["target_dt_c"], segments, k_factors,
               a.get("coldplate_thermal_resistance_c_per_w"), pump_curve,
               chip_power_w=a.get("chip_power_w"), junction_limit_c=a.get("junction_limit_c"),
               facility_supply_temp_c=a.get("facility_supply_temp_c"))
    pump = r["pump"] or {}
    t = r["temperatures"]
    return {
        "coolant": r["coolant"]["name"],
        "coolant_evaluated_at_c": r["coolant"]["evaluated_at_c"],
        "density_kg_m3": r["coolant"]["density_kg_m3"],
        "cp_j_kgk": r["coolant"]["cp_j_kgk"],
        "dynamic_viscosity_pa_s": r["coolant"]["dynamic_viscosity_pa_s"],
        "mass_flow_kg_s": r["flow"]["mass_flow_kg_s"],
        "total_flow_lpm": r["flow"]["total_lpm"],
        "total_flow_gpm": r["flow"]["total_gpm"],
        "loop_pressure_drop_kpa": r["hydraulics"]["loop_pressure_drop_kpa"],
        "flow_imbalance_ratio": r["hydraulics"]["flow_imbalance_ratio"],
        "split_established": r["hydraulics"]["split_established"],
        "split_max_residual_kpa": r["hydraulics"]["split_max_residual_kpa"],
        "branches": r["hydraulics"]["branches"],
        "pump_flow_lpm": pump.get("flow_lpm"),
        "pump_flow_gpm": pump.get("flow_gpm"),
        "pump_pressure_kpa": pump.get("pressure_kpa"),
        "pump_residual_kpa": pump.get("residual_kpa"),
        "pump_flow_margin_pct": pump.get("flow_margin_pct"),
        "pump_meets_required_flow": pump.get("meets_required_flow"),
        "return_temp_c": t["return_temp_c"],
        "approach_temp_k": t["approach_temp_k"],
        "junction_temp_c": t["junction_temp_c"],
        "junction_headroom_k": t["junction_headroom_k"],
        "ashrae_class": r["ashrae"]["class"],
        "ashrae_temperature_c": r["ashrae"]["temperature_c"],
        "ashrae_temperature_basis": r["ashrae"]["temperature_basis"],
        "not_established": r["not_established"],
    }
