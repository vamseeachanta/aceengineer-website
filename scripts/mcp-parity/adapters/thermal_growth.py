"""Parity adapter for the `thermal_growth` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def thermal_growth(a):
    from digitalmodel.subsea.pipeline.thermal_expansion import free_thermal_expansion

    g = free_thermal_expansion(a["length_m"], a["expansion_coefficient_per_c"], a["temperature_change_c"])
    return {"free_growth_m": g}
