"""Parity adapter for the `tug_beam_coefficients` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> digitalmodel keyword.
NAMES = {
    "wind_ship_type": "wind_ship_type",
    "wind_yaw_row": "wind_yaw_row",
    "current_hull": "current_hull",
    "water_depth_m": "water_depth_m",
    "super_height_m": "superstructure_height_m",
    "hull_height_m": "hull_height_m",
    "super_area_m2": "superstructure_area_m2",
    "hull_area_m2": "hull_area_m2",
    "side_area_m2": "longitudinal_area_m2",
    "lwl_m": "waterline_length_m",
    "beam_m": "beam_m",
    "draft_m": "draft_m",
    "midship_coef": "midship_coefficient",
    "volume_m3": "displaced_volume_m3",
}


def tug_beam_coefficients(a):
    from digitalmodel.tug.ufc_beam_coefficients import beam_coefficients as engine

    r = engine(**{NAMES[k]: v for k, v in a.items()})
    w, c = r["wind"], r["current"]
    return {
        "wind_area_m2": w["lateral_area_m2"],
        "wind_cy": w["lateral_coefficient"],
        "wind_cn": w["yaw_moment_coefficient"],
        "wind_cy_low": w["spread"]["lateral_coefficient"][0],
        "wind_cy_high": w["spread"]["lateral_coefficient"][1],
        "cur_area_m2": c["lateral_area_m2"],
        "cur_cy": c["lateral_coefficient"],
        "cur_cn": c["yaw_moment_coefficient"],
        "cur_cy_low": c["spread"]["lateral_coefficient"][0],
        "cur_cy_high": c["spread"]["lateral_coefficient"][1],
        "t_over_d": c["t_over_d"],
        "chi": c["chi"],
        "eccentricity_ratio": c["eccentricity_ratio"],
        "length_m": r["ship_length_m"],
    }
