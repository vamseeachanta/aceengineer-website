"""Parity adapter for the `hull_resistance_holtrop` MCP tool: tool arguments -> digitalmodel -> Node result keys.

The tool takes LCB aft of 0.5 LWL as positive; the engine takes it forward. The adapter changes the sign only.
"""

from __future__ import annotations


def hull_resistance_holtrop(a):
    from digitalmodel.naval_architecture.holtrop_mennen import hull_resistance_holtrop as engine

    args = {k: v for k, v in a.items() if k != "lcb_aft_percent_lwl"}
    r = engine(**args, lcb_percent_lwl_forward=-a["lcb_aft_percent_lwl"])
    return {
        "block_coefficient": r["derived"]["block_coefficient"],
        "prismatic_coefficient": r["derived"]["prismatic_coefficient"],
        "wetted_surface_m2": r["derived"]["wetted_surface_m2"],
        "form_factor_1_plus_k1": r["derived"]["form_factor_1_plus_k1"],
        "correlation_allowance": r["derived"]["correlation_allowance"],
        "by_speed": r["rows"],
    }
