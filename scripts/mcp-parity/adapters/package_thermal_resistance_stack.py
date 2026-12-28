"""Parity adapter for the `package_thermal_resistance_stack` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def package_thermal_resistance_stack(a):
    from digitalmodel.thermal.package_thermal import package_thermal_resistance_stack as engine

    a = dict(a)
    # Unit rename only: the tool's three sink fields are the engine's sink mapping.
    if "sink_rth_k_w" in a:
        sink = {"rth_k_w": a.pop("sink_rth_k_w")}
    else:
        sink = {"h_w_m2k": a.pop("sink_h_w_m2k"), "area_mm2": a.pop("sink_area_mm2")}
    r = engine(heatsink_coefficient_w_per_m2k_or_rth=sink, **a)
    # Notice, references, review and tool name are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("tool", "references", "review", "screening_notice")}
