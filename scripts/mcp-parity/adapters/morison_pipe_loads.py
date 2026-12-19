"""Parity adapter for the `morison_pipe_loads` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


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
