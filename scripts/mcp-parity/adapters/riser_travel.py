"""Parity adapter for the `riser_travel` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def riser_travel(a):
    from digitalmodel.drilling_riser.heave_response import RiserTravelInput
    from digitalmodel.drilling_riser.heave_response import riser_travel as dm_riser_travel

    out = dm_riser_travel(RiserTravelInput.from_mapping({
        "riser_length_m": a["length_m"],
        "top_tension_n": a["tension_kn"] * 1000.0,
        "weight_in_water_n_m": a["weight_kn_m"] * 1000.0,
        "axial_stiffness_n": a["riser_ea_kn"] * 1000.0,
        "steady_offset_m": a["offset_mean_m"],
        "dynamic_offset_m": a["offset_dyn_m"],
        "heave_amplitude_m": a["heave_m"],
        "tide_amplitude_m": a["tide_m"],
        "draft_change_m": a["draft_change_m"],
        "up_travel_available_m": a["up_stroke_m"],
        "down_travel_available_m": a["down_stroke_m"],
        "neutral_position_basis": a["neutral"],
    }))
    down, up = out.down_parts_m, out.up_parts_m
    return {
        "set_down_steady_m": out.set_down_steady_m,
        "set_down_total_m": out.set_down_total_m,
        "stretch_m": out.stretch_m,
        "stretch_in_up_travel_m": out.stretch_in_up_travel_m,
        "bottom_tension_kn": out.bottom_tension_n / 1000.0,
        "down_set_down_m": down["set_down_m"],
        "down_heave_m": down["heave_m"],
        "down_tide_m": down["tide_m"],
        "down_draft_m": down["draft_change_m"],
        "up_heave_m": up["heave_m"],
        "up_tide_m": up["tide_m"],
        "up_draft_m": up["draft_change_m"],
        "up_stretch_m": up["stretch_m"],
        "down_travel_m": out.down_travel_m,
        "up_travel_m": out.up_travel_m,
        "up_margin_m": out.up_margin_m,
        "down_margin_m": out.down_margin_m,
        "pass_fail": out.verdict.split(":", 1)[0],
        # Node words a pass without "PASS: " (the verdict is pass_fail); digitalmodel's text otherwise.
        "summary": out.verdict.removeprefix("PASS: "),
    }
