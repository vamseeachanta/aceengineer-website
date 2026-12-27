"""Parity adapter for the `pipe_pressure_containment_dnv` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_pressure_containment_dnv(a):
    from digitalmodel.subsea.pipeline.pipeline_pressure import (
        PipeMaterial,
        dnv_burst_resistance,
        dnv_containment_resistance_factor,
        dnv_maop,
    )

    d, t = a["outside_diameter_m"], a["wall_thickness_m"]
    mat = PipeMaterial("x", a["smys_mpa"], a["smts_mpa"])
    kw = {
        "t_fab_neg": a.get("fabrication_tolerance_pct", 0.0),
        "t_corr": a.get("corrosion_allowance_m", 0.0),
        "temp_derating": a.get("temperature_derating_mpa", 0.0),
    }
    return {
        "burst_resistance_mpa": dnv_burst_resistance(d, t, mat, **kw),
        "allowable_design_pressure_mpa": dnv_maop(d, t, mat, a["safety_class"], **kw),
        "resistance_factor": dnv_containment_resistance_factor(a["safety_class"]),
    }
