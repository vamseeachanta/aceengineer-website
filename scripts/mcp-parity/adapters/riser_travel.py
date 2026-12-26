"""Parity adapter for the `riser_travel` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def riser_travel(a):
    from digitalmodel.drilling_riser.heave_response import RiserTravelInput, riser_travel as engine

    r = engine(RiserTravelInput.from_mapping(dict(a)))
    return {
        "set_down_steady_m": r.set_down_steady_m,
        "set_down_total_m": r.set_down_total_m,
        "static_stretch_m": r.stretch_m,
        "stretch_in_up_travel_m": r.stretch_in_up_travel_m,
        "bottom_tension_n": r.bottom_tension_n,
        "up_travel_m": r.up_travel_m,
        "down_travel_m": r.down_travel_m,
        "up_margin_m": r.up_margin_m,
        "down_margin_m": r.down_margin_m,
        "verdict": r.verdict,
    }
