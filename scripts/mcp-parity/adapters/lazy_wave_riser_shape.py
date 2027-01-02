"""Parity adapter for the `lazy_wave_riser_shape` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

_SEGMENTS = (
    "hangoff_to_sag_bend",
    "sag_bend_to_buoyancy_start",
    "buoyancy_start_to_hog_bend",
    "hog_bend_to_buoyancy_end",
    "buoyancy_end_to_touchdown",
)


def lazy_wave_riser_shape(a):
    from digitalmodel.marine_ops.marine_analysis.catenary.lazy_wave import (
        LazyWaveConfiguration,
        LazyWaveSolver,
    )

    # hangoff_below_msl is a reporting datum that does not enter the geometry; the tool does not take it.
    config = LazyWaveConfiguration(
        hangoff_angle=a["hangoff_angle_deg"],
        hangoff_below_msl=0.0,
        hog_bend_above_seabed=a["hog_bend_above_seabed_m"],
        sag_bend_elevation=a["sag_bend_above_seabed_m"],
        weight_without_buoyancy=a["bare_weight_n_m"],
        weight_with_buoyancy=-a["buoyed_net_uplift_n_m"],
        vertical_distance=a["hangoff_to_seabed_m"],
    )
    r = LazyWaveSolver().solve(config)
    s = r.summary
    out = {
        "sag_bend_radius_m": r.hangoff_to_sag.bend_radius,
        "hog_bend_radius_m": r.buoyancy_to_hog.bend_radius,
        "hangoff_to_buoyancy_arc_m": s["HangOffToBuoyancy"]["S"],
        "hangoff_to_buoyancy_horizontal_m": s["HangOffToBuoyancy"]["X"],
        "buoyed_length_m": s["Buoyancy"]["S"],
        "buoyed_horizontal_m": s["Buoyancy"]["X"],
        "touchdown_arc_m": s["BuoyancyToTouchDown"]["S"],
        "touchdown_horizontal_m": s["BuoyancyToTouchDown"]["X"],
        "total_arc_length_m": r.total_arc_length,
        "total_horizontal_distance_m": r.total_horizontal_distance,
        "horizontal_force_n": r.horizontal_force,
        "vertical_force_n": r.vertical_force,
        "top_tension_n": r.total_tension,
        "vertical_closure_error_m": r.vertical_closure_error,
    }
    # The segments are listed in the engine's order; the tool names each one in `segment`.
    for i, (name, seg) in enumerate(zip(_SEGMENTS, r.segments)):
        out[f"segments[{i}].segment"] = name
        out[f"segments[{i}].arc_length_m"] = seg.arc_length
        out[f"segments[{i}].horizontal_distance_m"] = seg.horizontal_distance
        out[f"segments[{i}].vertical_distance_m"] = seg.vertical_distance
        out[f"segments[{i}].bend_radius_m"] = seg.bend_radius
        out[f"segments[{i}].weight_n_m"] = seg.weight_per_length
    return out
