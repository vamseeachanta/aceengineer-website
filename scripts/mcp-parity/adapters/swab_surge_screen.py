"""Parity adapter for the `swab_surge_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def swab_surge_screen(a):
    """Map a tool case to SwabSurge. Numeric inputs are finite real scalars, including NumPy numbers."""
    from digitalmodel.common.validate import finite
    from digitalmodel.well.drilling.swab_surge import SwabSurge

    engine = SwabSurge(
        pipe_od=a["pipe_od_in"],
        pipe_id=a["pipe_id_in"],
        hole_diameter=a["hole_diameter_in"],
        mud_weight=a["mud_density_ppg"],
        tvd=a["tvd_ft"],
        plastic_viscosity=a["plastic_viscosity_cp"],
        yield_point=a["yield_point_lbf_100ft2"],
        # Unlike the other numeric inputs, the engine checks Kc with np.integer, which includes timedelta64.
        clinging_constant=finite("clinging_constant", a.get("clinging_constant", 0.45)),
        pipe_config=a.get("pipe_end", "closed"),  # rename: pipe_end -> pipe_config
    )
    at_speed = engine.evaluate(a["trip_speed_ft_min"]).as_dict()
    limits = engine.max_safe_trip_speed(a["pore_pressure_emw_ppg"], a["fracture_emw_ppg"]).as_dict()
    return {
        "effective_velocity_ft_min": at_speed["effective_velocity_ft_min"],
        "pressure_psi": at_speed["pressure_psi"],
        "surge_emw_ppg": at_speed["surge_emw_ppg"],
        "swab_emw_ppg": at_speed["swab_emw_ppg"],
        "swab_limited_ft_min": limits["swab_limited_ft_min"],
        "surge_limited_ft_min": limits["surge_limited_ft_min"],
        "governing_ft_min": limits["governing_ft_min"],
    }
