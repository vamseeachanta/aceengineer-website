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


def _curve(name, rows):
    """Convert rows of two finite real scalars. RuptureInputs checks shape, order and range."""
    from digitalmodel.common.validate import finite

    return tuple(
        tuple(finite(f"{name}.{i}.{j}", value) for j, value in enumerate(row))
        for i, row in enumerate(rows)
    )


def blowdown_fire_screen(a):
    """Map finite real scalars and paired curves to the engine, including NumPy numeric scalars."""
    from digitalmodel.common.validate import finite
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
        **{field: finite(key, a[key]) for key, field in _WALL.items()}, property_citation=user
    )
    rupture = RuptureInputs(
        initial_pressure_mpa=finite("p0_mpa", a["p0_mpa"]),
        depressuring_curve=_curve("p_curve", a["p_curve"]),
        pressure_citation=user,
        strength_curve=_curve("s_curve", a["s_curve"]),
        strength_citation=user,
    )
    flux = CitedValue(
        value=finite("q_kw_m2", a["q_kw_m2"]), unit="kW/m2", citation=user
    )
    r = screen_time_to_rupture(
        wall,
        rupture,
        flux,
        start_delay_s=finite("delay_s", a["delay_s"]),
        duration_s=finite("fire_s", a["fire_s"]),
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
