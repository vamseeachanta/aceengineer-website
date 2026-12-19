"""Parity adapter for the `submerged_pipe_weight` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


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
