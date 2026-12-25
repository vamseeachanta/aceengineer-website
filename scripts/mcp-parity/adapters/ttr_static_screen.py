"""Parity adapter for the `ttr_static_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def ttr_static_screen(a):
    from digitalmodel.subsea.riser.ttr_screening import screen_ttr

    r = screen_ttr(
        length_m=a["length_m"],
        outer_diameter_m=a["od_m"],
        wall_thickness_m=a["wt_m"],
        inner_strings=[(s["od_m"], s["wt_m"]) for s in a.get("inner", [])],
        steel_density_kg_m3=a["steel_kg_m3"],
        youngs_modulus_pa=a["e_gpa"] * 1e9,
        contents_density_kg_m3=a["fluid_kg_m3"],
        seawater_density_kg_m3=a["sea_kg_m3"],
        top_offset_m=a["offset_m"],
        current_load_n_per_m=a["current_n_m"],
        minimum_tension_factor=a["tf_min"],
        stroke_capacity_m=a["stroke_cap_m"],
        top_tension_n=a.get("top_tension_n"),
        tension_factor=a.get("tf"),
        base_rotational_stiffness_nm_per_rad=a.get("base_k_nm_rad"),
    )
    resp = r.response
    return {
        "submerged_weight_n_per_m": r.submerged_weight_n_per_m,
        "total_submerged_weight_n": r.total_submerged_weight_n,
        "top_tension_n": r.top_tension_n,
        "base_tension_n": r.base_tension_n,
        "tension_factor": r.tension_factor,
        "geometric_stroke_m": r.geometric_stroke_m,
        "geometric_stroke_ratio": r.geometric_stroke_ratio,
        "base_moment_nm": r.base_moment_nm,
        "angle_lower_rad": resp.angle_lower_rad,
        "angle_upper_rad": resp.angle_upper_rad,
        "shear_lower_n": resp.shear_lower_n,
        "max_bending_moment_nm": resp.max_bending_moment_nm,
        "peak_location_m": resp.peak_location_m,
        "small_angle_exceeded": resp.small_angle_exceeded,
        "not_established": list(r.not_established),
    }
