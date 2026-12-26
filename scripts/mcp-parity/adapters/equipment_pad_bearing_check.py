"""Parity adapter for the `equipment_pad_bearing_check` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def equipment_pad_bearing_check(a):
    from digitalmodel.structural.equipment_support import equipment_pad_bearing_check as engine

    args = dict(a)
    args["pad_dims_m"] = (args.pop("pad_length_m"), args.pop("pad_width_m"))
    r = engine(**args)
    # The engine's nested result, flattened to the tool's keys; text notes and the edition basis are not compared.
    b, o, s, anc, soil = r["bearing"], r["overturning"], r["sliding"], r["anchorage"], r["soil"]
    return {
        "within_limits": r["passes"],
        "failed_checks": r["failed_checks"],
        "not_established": r["not_established"],
        "lateral_load": r["lateral_load"],
        "bearing_combination": b["combination"],
        "bearing_vertical_kn": b["vertical_kn"],
        "bearing_eccentricity_m": b["eccentricity_m"],
        "bearing_full_contact": b["full_contact"],
        "bearing_contact_length_m": b["contact_length_m"],
        "bearing_q_max_kpa": b["q_max_kpa"],
        "bearing_q_min_kpa": b["q_min_kpa"],
        "bearing_allowable_kpa": b["allowable_kpa"],
        "bearing_allowable_source": b["allowable_source"],
        "bearing_utilisation": b["utilisation"],
        "overturning_combination": o["combination"],
        "overturning_resisting_moment_knm": o["resisting_moment_knm"],
        "overturning_moment_knm": o["overturning_moment_knm"],
        "overturning_ratio": o["ratio"],
        "sliding_demand_kn": s["demand_kn"],
        "sliding_resistance_kn": s["resistance_kn"],
        "sliding_ratio": s["ratio"],
        "anchor_tension_per_side_kn": None if anc is None else anc["tension_per_side_kn"],
        "anchor_shear_kn": None if anc is None else anc["shear_kn"],
        "soil_class": None if soil is None else soil["soil_class"],
        "soil_vertical_kpa": None if soil is None else soil["vertical_kpa"],
        "soil_friction_coefficient": None if soil is None else soil["friction_coefficient"],
        "soil_cohesion_kpa": None if soil is None else soil["cohesion_kpa"],
    }
