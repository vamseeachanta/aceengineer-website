"""Parity adapter for the `fire_water_demand_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

_PATH = {
    "path_length_ft": "length_ft",
    "path_equivalent_length_ft": "equivalent_length_ft",
    "path_diameter_in": "diameter_in",
    "path_c_factor": "c_factor",
    "path_elevation_ft": "elevation_ft",
}
_OPTIONAL = ("end_sprinkler_flow_gpm", "end_sprinkler_pressure_psi", "friction_loss_psi",
             "elevation_psi", "base_of_riser_pressure_psi")


def fire_water_demand_screen(a):
    from digitalmodel.thermal.fire_water_demand_screen import fire_water_demand_screen as engine

    path = {engine_key: a[key] for key, engine_key in _PATH.items() if key in a}
    kwargs = {key: a[key] for key in (
        "criteria", "system_type", "design_area_ft2", "ceiling_height_ft", "supervised_monitored",
        "hose_from_tank", "overage_factor", "sprinkler_flow_gpm", "sprinkler_k",
        "sprinkler_coverage_ft2") if key in a}
    r = engine(a["hazard_class"], path=path or None, **kwargs)
    out = {key: r[key] for key in (
        "criteria", "hazard_class", "system_type", "density_gpm_ft2", "design_area_ft2",
        "sprinkler_flow_gpm", "hose_allowance_gpm", "total_flow_gpm", "duration_min",
        "tank_volume_gal", "tank_volume_m3", "total_flow_m3_h")}
    out.update({key: r.get(key) for key in _OPTIONAL})
    return out
