"""Parity adapter for the `pipe_burst` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_burst(a):
    # pipeline_pressure must be imported first (circular import on main, see #282).
    import digitalmodel.subsea.pipeline.pipeline_pressure  # noqa: F401
    from digitalmodel.subsea.pipeline.pipeline_pressure import PipeMaterial
    from digitalmodel.subsea.pipeline.pipeline_pressure_workflow import (
        api_burst_pressure,
        api_internal_pressure_check,
    )

    mat = PipeMaterial("x", a["smys_mpa"], a["smts_mpa"])
    if "burst_design_factor" not in a:
        return {"burst_pressure_mpa": api_burst_pressure(a["outside_diameter_m"], a["wall_thickness_m"], mat)}
    # Net internal pressure is p_i with p_e = 0; the design factor is the user's value.
    r = api_internal_pressure_check(
        a["net_internal_pressure_mpa"], 0.0, a["outside_diameter_m"], a["wall_thickness_m"], mat,
        df_burst=a["burst_design_factor"], pressure_basis=a["pressure_type"].removesuffix("_pressure"),
    )
    return {
        "burst_pressure_mpa": r["p_b"],
        "test_pressure_limit_mpa": r["p_test_allowable"],
        "design_pressure_limit_mpa": r["p_design_allowable"],
        "incidental_pressure_limit_mpa": r["p_incidental_allowable"],
        "allowable_pressure_mpa": r["p_allowable"],
        "utilisation": r["utilization"],
        "pass_fail": "PASS" if r["pass"] else "FAIL",
    }
