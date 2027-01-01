"""Parity adapter for the `generator_sizing_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def generator_sizing_screen(a):
    from digitalmodel.power.generator_sizing import generator_sizing_screen as engine

    # The engine takes no nameplate kVA (digitalmodel#9755): the tool's unit_rating_kva is dropped, not converted.
    # Where it equals unit_rating_kw / power_factor the engine's nameplate base is the same; the other cases are
    # listed under known_drift in cases/generator_sizing_screen.json.
    r = engine(**{k: v for k, v in a.items() if k != "unit_rating_kva"})
    # The engine nests the three derating factors; the tool returns them flat under derating_factor_<key>.
    out = {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice",
                                                   "edition_basis", "derating_factors")}
    for key, value in r["derating_factors"].items():
        out[f"derating_factor_{key}"] = value
    return out
