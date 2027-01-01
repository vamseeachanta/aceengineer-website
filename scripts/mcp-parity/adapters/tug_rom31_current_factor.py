"""Parity adapter for the `tug_rom31_current_factor` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def tug_rom31_current_factor(a):
    from digitalmodel.tug.rom31_beam_coefficients import current_transverse_factor as engine

    r = engine(water_depth_m=a["water_depth_m"], draft_m=a["draft_m"])
    return {
        "depth_draft_ratio": r["depth_draft_ratio"],
        "c_ct": r["value"],
        "c_ct_uncertainty": r["uncertainty"],
        "status": r["status"],
    }
