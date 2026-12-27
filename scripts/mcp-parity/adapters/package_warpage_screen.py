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
    die, sub = sorted(a["die_dims_mm"]), sorted(a["substrate_dims_mm"])
    if any(d > s for d, s in zip(die, sub)):
        raise ValueError("die must fit in substrate")
    if "die_layers" in a:
        # The engine uses the die diagonal as its inner span. For the substrate
        # strip use the largest similar rectangle inside the die, then evaluate
        # the actual die diagonal separately on a matching substrate.
        scale = min(d / s for d, s in zip(die, sub))
        r = engine(**{**a, "die_dims_mm": [s * scale for s in sub]})
        r["warpage"]["die"] = engine(**{**a, "substrate_dims_mm": die})["warpage"]["die"]
    else:
        r = engine(**a)
    # The tool requests a caller limit and omits the engine's B112 limit attribution.
    r["limit"].pop("gap", None)
    r["not_established"] = [item for item in r["not_established"] if "JESD22-B112" not in item]
    # A flat stack has an infinite radius in the engine; JSON holds no infinity, so the tool returns null.
    if math.isinf(r["radius_m"]):
        r["radius_m"] = None
    # Notice, references, review and tool name are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("tool", "references", "review", "screening_notice")}
