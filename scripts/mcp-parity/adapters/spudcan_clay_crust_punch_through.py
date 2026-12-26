"""Parity adapter for the `spudcan_clay_crust_punch_through` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def spudcan_clay_crust_punch_through(a):
    from digitalmodel.geotechnical.spudcan_clay_crust import stiff_over_soft_clay_screen as screen

    r = screen(**a)
    governing = r["methods"][r["governing_method"]]
    keys = (
        "governing_method", "peak_load_kn", "peak_tip_depth_m", "spread_ratio", "preload_to_peak_ratio",
        "punch_through_margin_kn", "punch_through_flag",
    )
    out = {key: r[key] for key in keys}
    out["peak_reaction_kn"] = out.pop("peak_load_kn")
    out["peak_reaction_depth_m"] = out.pop("peak_tip_depth_m")
    return {
        **out,
        "interface_load_kn": governing["interface_load_kn"],
        "capacity_drop": governing["capacity_drop"],
        "peak_load_6_34_kn": r["methods"]["punching_6.34"]["peak_load_kn"],
        "peak_load_6_05_kn": r["methods"]["punching_6.05"].get("peak_load_kn"),
        "soft_gradient_kpa_m": r["assumptions"]["soft_gradient_kpa_m"],
        "crust_cone_factor": r["assumptions"]["crust_cone_factor"],
        "su_crust_used_kpa": r["assumptions"]["su_crust_used_kpa"],
        "not_established": [k for k, v in r["methods"].items() if v["status"] == "not established"],
        "curve": r["curve"],
    }
