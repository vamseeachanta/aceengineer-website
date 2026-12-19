"""Parity adapter for the `pipe_collapse` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_collapse(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_collapse_pressure,
        api_elastic_collapse_pressure,
    )

    d, t = a["outside_diameter_m"], a["wall_thickness_m"]
    e, nu = a["youngs_modulus_mpa"], a["poisson_ratio"]
    return {
        "collapse_pressure_mpa": api_collapse_pressure(d, t, a["smys_mpa"], e, nu),
        "elastic_collapse_pressure_mpa": api_elastic_collapse_pressure(d, t, e, nu),
    }
