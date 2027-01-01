"""Parity adapter for the `pile_axial_load_displacement` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

# Tool rule, repeated from mcp-server/tools/pile-axial-load-displacement.js: equal elements of at most 0.5 m per layer.
MAX_ELEMENT_M = 0.5


def pile_axial_load_displacement(a):
    from digitalmodel.geotechnical.pile_load_displacement import head_displacement_at_load, load_displacement_curve
    from digitalmodel.geotechnical.pile_load_transfer import qz_curve, tz_curve

    d = a["diameter_m"]
    segments = []
    for layer in a["layers"]:
        n = max(1, math.ceil(layer["thickness_m"] / MAX_ELEMENT_M))
        tz = tz_curve(layer["soil_type"], d, layer["tmax_kpa"], layer.get("residual_ratio"))
        segments += [{"thickness_m": layer["thickness_m"] / n, "perimeter_m": math.pi * d, "tz_kpa": tz}] * n
    tip = qz_curve(d, a["end_bearing_kpa"] * a["tip_area_m2"])
    r = load_displacement_curve(segments, tip, a["ea_kn"], None, a.get("free_length_m", 0.0))
    keys = ("tip_displacement_m", "tip_kn", "shaft_kn", "head_load_kn", "mudline_displacement_m", "head_displacement_m")
    out = {
        "peak_head_load_kn": r["peak_head_load_kn"],
        "element_count": len(segments),
        "points": [{k: p[k] for k in keys} for p in r["points"]],
    }
    if "head_load_kn" in a:
        at = head_displacement_at_load(r, a["head_load_kn"])
        out["at_head_load"] = {k: at[k] for k in ("status", "head_load_kn", "head_displacement_m") + keys if k in at}
    return out
