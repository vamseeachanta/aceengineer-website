"""Parity adapter for the `package_warpage_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def package_warpage_screen(a):
    from digitalmodel.thermal.package_thermal import package_warpage_screen as engine

    a = dict(a)
    # Shape rename only: the tool's list of layer objects is the engine's three parallel lists.
    layers = a.pop("stack_layers")
    a.update(
        layer_cte_ppm_per_k=[x["cte_ppm_per_k"] for x in layers],
        layer_moduli_gpa=[x["modulus_gpa"] for x in layers],
        layer_thicknesses_mm=[x["thickness_mm"] for x in layers],
    )
    die, sub = sorted(a["die_dims_mm"]), list(a["substrate_dims_mm"])
    if any(d > s for d, s in zip(die, sorted(sub))):
        raise ValueError("die must fit in substrate")
    # The tool lays the die's long side along the substrate's long side. The engine
    # (digitalmodel >= 4c95d8bf) keeps the die as given when it fits and clips the
    # substrate diagonal at the first die edge, so pass the die in that orientation.
    a["die_dims_mm"] = die if sub[0] <= sub[1] else die[::-1]
    r = engine(**a)
    # The tool requests a caller limit and omits the engine's B112 limit attribution.
    r["limit"].pop("gap", None)
    r["not_established"] = [item for item in r["not_established"] if "JESD22-B112" not in item]
    # A flat stack has an infinite radius in the engine; JSON holds no infinity, so the tool returns null.
    if math.isinf(r["radius_m"]):
        r["radius_m"] = None
    # Notice, references, review and tool name are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("tool", "references", "review", "screening_notice")}
