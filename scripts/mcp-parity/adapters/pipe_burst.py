"""Parity adapter for the `pipe_burst` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_burst(a):
    # pipeline_pressure must be imported first (circular import on main, see #282).
    import digitalmodel.subsea.pipeline.pipeline_pressure  # noqa: F401
    from digitalmodel.subsea.pipeline.pipeline_pressure import PipeMaterial
    from digitalmodel.subsea.pipeline.pipeline_pressure_workflow import api_burst_pressure

    p = api_burst_pressure(
        a["outside_diameter_m"],
        a["wall_thickness_m"],
        PipeMaterial("x", a["smys_mpa"], a["smts_mpa"]),
    )
    return {"burst_pressure_mpa": p}
