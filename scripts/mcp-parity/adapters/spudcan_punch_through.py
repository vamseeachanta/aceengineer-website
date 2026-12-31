"""Parity adapter for the `spudcan_punch_through` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def spudcan_punch_through(a):
    from digitalmodel.geotechnical.spudcan_tool import spudcan_punch_through as screen

    names = {"spudcan_diameter_m": "diameter_m", "spudcan_area_m2": "area_m2",
             "sand_weight_kn_m3": "sand_submerged_weight_kn_m3", "clay_weight_kn_m3": "clay_submerged_weight_kn_m3"}
    r = screen(**{names.get(key, key): value for key, value in a.items()})
    # The peak and interface pressures are the curve points digitalmodel labels "peak" and "clay" at the interface.
    peak = next(p for p in r["curve"] if p["branch"] == "peak")
    interface = next(p for p in r["curve"] if p["depth_m"] == r["interface_depth_m"])
    keys = (
        "peak_load_kn", "peak_depth_m", "interface_load_kn", "interface_depth_m", "post_peak_drop_kn",
        "capacity_drop", "preload_utilisation_of_peak", "preload_reaches_peak", "punch_through_flag",
        "peak_recovery_depth_m", "preload_equilibrium_depth_m",
    )
    return {
        **{key: r[key] for key in keys},
        "peak_pressure_kpa": peak["pressure_kpa"],
        "interface_pressure_kpa": interface["pressure_kpa"],
        **{key: r["assumptions"][key] for key in
           ("critical_state_friction_deg", "log_crushing_strength_kpa", "base_cone_angle_deg")},
        "curve": [{"bearing_depth_m": p["depth_m"], "pressure_kpa": p["pressure_kpa"], "reaction_kn": p["load_kn"],
                   "curve_branch": p["branch"]} for p in r["curve"]],
    }
