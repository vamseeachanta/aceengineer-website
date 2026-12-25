"""Parity adapter for the `pipe_combined_loading` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_combined_loading(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        PipeMaterial,
        api_combined_loading_internal_check,
    )

    r = api_combined_loading_internal_check(
        p_i=a["internal_pressure_mpa"],
        p_e=a["external_pressure_mpa"],
        T_e=a["effective_tension_kn"] * 1000,  # unit: kN to N
        M=0.0,  # API RP 1111 Equation (8) has no bending term
        D=a["outside_diameter_m"],
        t=a["wall_thickness_m"],
        mat=PipeMaterial("x", a["smys_mpa"], a["smts_mpa"]),
        phi={"operational": 0.90, "extreme": 0.96, "hydrotest": 0.96}[a["load_condition"]],
    )
    return {
        "pass_fail": "PASS" if r["pass"] else "FAIL",
        "utilisation": r["utilization"],
        "burst_pressure_mpa": r["p_b"],
        "yield_tension_kn": r["T_y"] / 1000,  # unit: N to kN
    }
