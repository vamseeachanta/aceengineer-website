"""Parity adapter for the `blowdown_fire_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> WallThermalInputs field (names only, units unchanged).
_WALL = {
    "wt_m": "wall_thickness_m",
    "od_m": "outside_diameter_m",
    "rho_kg_m3": "density_kg_m3",
    "cp_j_kg_k": "specific_heat_j_kg_k",
    "k_w_m_k": "thermal_conductivity_w_m_k",
    "alpha": "absorptivity",
    "eps": "emissivity",
    "h_w_m2_k": "convection_coefficient_w_m2_k",
    "wall_c": "initial_temperature_c",
    "sink_c": "sink_temperature_c",
}


def _float(value):
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else value


def _curve(rows):
    return tuple((_float(x), _float(y)) for x, y in rows)


def blowdown_fire_screen(a):
    from digitalmodel.foam_system.sizing import Citation
    from digitalmodel.technical_safety.blowdown_screen import (
        RuptureInputs,
        WallThermalInputs,
        screen_time_to_rupture,
    )
    from digitalmodel.technical_safety.criteria import CitedValue

    # The tool takes no citations: the values and their sources are the user's.
    user = Citation("user input", "as supplied", "blowdown_fire_screen argument")

    wall = WallThermalInputs(
        **{field: _float(a[key]) for key, field in _WALL.items()}, property_citation=user
    )
    rupture = RuptureInputs(
        initial_pressure_mpa=_float(a["p0_mpa"]),
        depressuring_curve=_curve(a["p_curve"]),
        pressure_citation=user,
        strength_curve=_curve(a["s_curve"]),
        strength_citation=user,
    )
    flux = CitedValue(
        value=_float(a["q_kw_m2"]), unit="kW/m2", citation=user
    )
    r = screen_time_to_rupture(
        wall,
        rupture,
        flux,
        start_delay_s=_float(a["delay_s"]),
        duration_s=_float(a["fire_s"]),
    )
    return {
        "status": r.status,
        "time_to_rupture_s": r.time_to_rupture_s,
        "stop_time_s": r.stop_time_s,
        "peak_wall_temperature_c": r.peak_wall_temperature_c if r.times_s else None,
        "biot_number": r.biot_number,
        "lumped_model_valid": r.lumped_model_valid,
        "samples": len(r.times_s),
        "at_stop": {
            "wall_temperature_c": r.wall_temperature_c[-1],
            "pressure_mpa": r.pressure_mpa[-1],
            "hoop_stress_mpa": r.hoop_stress_mpa[-1],
            "strength_mpa": r.strength_mpa[-1],
        }
        if r.times_s
        else None,
    }
