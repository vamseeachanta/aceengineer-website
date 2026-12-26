"""Parity adapter for the `package_warpage_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def package_warpage_screen(a):
    from digitalmodel.thermal.package_thermal import package_warpage_screen as engine

    a = dict(a)
    # Shape rename only: the tool's list of layer objects is the engine's three parallel lists.
    layers = a.pop("stack_layers")
    r = engine(
        layer_cte_ppm_per_k=[x["cte_ppm_per_k"] for x in layers],
        layer_moduli_gpa=[x["modulus_gpa"] for x in layers],
        layer_thicknesses_mm=[x["thickness_mm"] for x in layers],
        **a,
    )
    # A flat stack has an infinite radius in the engine; JSON holds no infinity, so the tool returns null.
    if math.isinf(r["radius_m"]):
        r["radius_m"] = None
    # Notice, references, review and tool name are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("tool", "references", "review", "screening_notice")}
