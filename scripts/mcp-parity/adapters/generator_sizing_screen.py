"""Parity adapter for the `generator_sizing_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def generator_sizing_screen(a):
    from digitalmodel.power.generator_sizing import generator_sizing_screen as engine

    # The engine takes neither the maker kVA multiplier nor the motor starting power factor: the tool's kva_factor and
    # motor_pf are dropped, not converted. The outputs that follow from them are listed under known_drift in
    # cases/generator_sizing_screen.json.
    r = engine(**{k: v for k, v in a.items() if k not in ("kva_factor", "motor_pf")})
    # The engine nests the three derating factors; the tool returns them flat under derating_factor_<key>.
    out = {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice",
                                                   "edition_basis", "derating_factors")}
    for key, value in r["derating_factors"].items():
        out[f"derating_factor_{key}"] = value
    return out
