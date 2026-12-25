"""Parity adapter for the `propagating_buckle` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def propagating_buckle(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_arrestor_limit,
        api_propagating_buckle_pressure,
        api_transition_water_depth,
        api_water_pressure,
    )

    d, t, smys = a["outside_diameter_m"], a["wall_thickness_m"], a["smys_mpa"]
    rho = a.get("seawater_density_kg_m3", 1025.0)
    arrestor = api_arrestor_limit(d, t, smys, rho_sw=rho)
    out = {
        "arrestor_design_factor": arrestor["design_factor"],
        "arrestor_pressure_limit_mpa": arrestor["pressure"],
        "arrestor_water_depth_limit_m": arrestor["water_depth"],
        "propagating_buckle_pressure_mpa": api_propagating_buckle_pressure(d, t, smys),
        "transition_water_depth_m": api_transition_water_depth(d, t, smys, rho_sw=rho),
    }
    if "water_depth_m" in a:
        out["external_pressure_mpa"] = api_water_pressure(a["water_depth_m"], rho_sw=rho)
    return out
