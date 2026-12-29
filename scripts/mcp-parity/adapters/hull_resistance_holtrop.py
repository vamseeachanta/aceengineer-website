"""Parity adapter for the `hull_resistance_holtrop` MCP tool: tool arguments -> digitalmodel -> Node result keys.

The tool takes LCB aft of 0.5 LWL as positive. Check singular inputs before passing forward LCB to the engine.
"""

from __future__ import annotations

from sys import float_info


def hull_resistance_holtrop(a):
    # Guard dimensionless boundaries that can round just inside the regression domain.
    tol = 8 * float_info.epsilon
    cb = a["displacement_volume_m3"] / (a["length_waterline_m"] * a["beam_m"] * a["draft_m"])
    cp = cb / a["midship_coefficient"]
    lcb = -a["lcb_aft_percent_lwl"]
    if not 0.25 + tol < cp < 0.95 - tol:
        raise ValueError("singular or out-of-range CP")
    run_numerator = (1 - cp) * (4 * cp - 1) + 0.06 * cp * lcb
    if run_numerator <= tol or 1 - cp - 0.0225 * abs(lcb) <= tol:
        raise ValueError("singular or invalid length of run or LCB term")

    from digitalmodel.naval_architecture.holtrop_mennen import hull_resistance_holtrop as engine

    args = {k: v for k, v in a.items() if k != "lcb_aft_percent_lwl"}
    r = engine(**args, lcb_percent_lwl_forward=lcb)
    return {
        "block_coefficient": r["derived"]["block_coefficient"],
        "prismatic_coefficient": r["derived"]["prismatic_coefficient"],
        "wetted_surface_m2": r["derived"]["wetted_surface_m2"],
        "form_factor_1_plus_k1": r["derived"]["form_factor_1_plus_k1"],
        "correlation_allowance": r["derived"]["correlation_allowance"],
        "by_speed": r["rows"],
    }
