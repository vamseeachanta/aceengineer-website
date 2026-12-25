"""Parity adapter for the `pipe_bending_external_pressure` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_bending_external_pressure(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        api_combined_loading_external_check,
        api_ovality_reduction_factor,
    )

    ovality = a["ovality_percent"] / 100  # unit: percent to fraction
    r = api_combined_loading_external_check(
        epsilon=a["bending_strain_percent"] / 100,  # unit: percent to fraction
        p_e=a["external_pressure_mpa"],
        p_i=a["internal_pressure_mpa"],
        D=a["outside_diameter_m"],
        t=a["wall_thickness_m"],
        SMYS=a["smys_mpa"],
        ovality=ovality,
        condition={"installation": "installation", "in_place": "in-place"}[a["load_condition"]],
        manufacturing=a["manufacturing"],
    )
    return {
        "pass_fail": "PASS" if r["pass"] else "FAIL",
        "utilisation": r["utilization"],
        "collapse_pressure_mpa": r["p_c"],
        "ovality_reduction_factor": api_ovality_reduction_factor(ovality),
        "pure_bending_buckling_strain_percent": r["epsilon_b"] * 100,  # unit: fraction to percent
    }
