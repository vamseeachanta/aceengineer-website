"""Parity adapter for the `pipe_collapse` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_collapse(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_collapse_pressure,
        api_elastic_collapse_pressure,
        api_external_collapse_check,
    )

    d, t = a["outside_diameter_m"], a["wall_thickness_m"]
    e, nu = a["youngs_modulus_mpa"], a["poisson_ratio"]
    out = {
        "collapse_pressure_mpa": api_collapse_pressure(d, t, a["smys_mpa"], e, nu),
        "elastic_collapse_pressure_mpa": api_elastic_collapse_pressure(d, t, e, nu),
    }
    if "manufacturing" in a:
        # The check fixes E, nu, seawater density, g and zero ovality; the tool refuses other E and nu.
        r = api_external_collapse_check(a["water_depth_m"], d, t, a["smys_mpa"], manufacturing=a["manufacturing"])
        out.update({
            "water_pressure_mpa": r["p_water"],
            "allowable_pressure_mpa": r["p_allowable"],
            "utilisation": r["utilization"],
            "pass_fail": "PASS" if r["pass"] else "FAIL",
        })
    return out
