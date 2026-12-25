"""Parity adapter for the `tug_push_alongside` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

# Tool argument -> digitalmodel keyword.
NAMES = {
    "length_m": "ship_length_m",
    "wind_m_s": "wind_speed_m_s",
    "wind_area_m2": "wind_lateral_area_m2",
    "wind_cy": "wind_lateral_coefficient",
    "wind_cn": "wind_yaw_moment_coefficient",
    "cur_m_s": "current_speed_m_s",
    "cur_area_m2": "current_lateral_area_m2",
    "cur_cy": "current_lateral_coefficient",
    "cur_cn": "current_yaw_moment_coefficient",
    "fwd_m": "tug_forward_position_m",
    "aft_m": "tug_aft_position_m",
    "bollard_tf": "tug_bollard_pull_tf",
    "push_frac": "push_fraction_of_bollard_pull",
    "n_fwd": "tugs_forward",
    "n_aft": "tugs_aft",
}


def tug_push_alongside(a):
    from digitalmodel.tug.push_alongside import tug_push_alongside as engine

    # aft_m is the distance aft of midships; the engine takes the position, forward positive.
    r = engine(**{NAMES[k]: (-v if k == "aft_m" else v) for k, v in a.items()})
    out = {
        "lateral_force_kn": r["lateral_force_kn"],
        "yaw_moment_kn_m": r["yaw_moment_kn_m"],
        "wind_force_kn": r["wind_force_kn"],
        "current_force_kn": r["current_force_kn"],
        "push_capacity_per_tug_tf": r["positions"]["forward"]["push_capacity_per_tug_tf"],
    }
    for name in ("forward", "aft"):
        p = r["positions"][name]
        out[f"push_required_{name}_tf"] = p["push_required_tf"]
        out[f"tugs_needed_{name}"] = p["tugs_needed"]
        out[f"utilisation_{name}"] = p["utilisation"]
        out[f"status_{name}"] = p["status"]
    out["tugs_needed_total"] = r["tugs_needed_total"]
    limiting = r["limiting_wind_speed_m_s"]
    # JSON holds no infinity: the tool answers null with a warning where no wind speed limits the fleet.
    out["limiting_wind_speed_m_s"] = None if limiting is None or math.isinf(limiting) else limiting
    return out
