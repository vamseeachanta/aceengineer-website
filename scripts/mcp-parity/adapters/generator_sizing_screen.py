"""Parity adapter for the `generator_sizing_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def generator_sizing_screen(a):
    from digitalmodel.power.generator_sizing import generator_sizing_screen as engine

    r = engine(**a)
    # The engine nests the three derating factors; the tool returns them flat under derating_factor_<key>.
    out = {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice",
                                                   "edition_basis", "derating_factors")}
    for key, value in r["derating_factors"].items():
        out[f"derating_factor_{key}"] = value
    return out
