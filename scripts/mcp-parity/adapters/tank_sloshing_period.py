"""Parity adapter for the `tank_sloshing_period` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def tank_sloshing_period(a):
    from digitalmodel.hydrodynamics.sloshing import api650_convective_period

    return {"convective_period_s": api650_convective_period(a["tank_diameter_m"], a["liquid_height_m"])}
