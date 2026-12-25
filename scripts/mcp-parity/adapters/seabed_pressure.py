"""Parity adapter for the `seabed_pressure` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def seabed_pressure(a):
    from digitalmodel.hydrostatics.fluid_column import hydrostatic_pressure, pa_to_psi
    from digitalmodel.hydrostatics.fluid_column import seabed_pressure as dm_seabed_pressure

    rho, h, g = a["density_kg_m3"], a["height_m"], a["gravity_m_s2"]
    p = dm_seabed_pressure(rho, h, surface_pressure=a["surface_pressure_pa"], gravity=g)
    return {
        "seabed_pressure_pa": p,
        "seabed_pressure_psi": pa_to_psi(p),
        "column_pressure_rise_pa": hydrostatic_pressure(rho, h, gravity=g),
    }
