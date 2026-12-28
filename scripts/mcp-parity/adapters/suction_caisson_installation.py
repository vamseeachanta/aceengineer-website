"""Parity adapter for the `suction_caisson_installation` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

from dataclasses import asdict

# Tool argument -> digitalmodel argument (shorter names keep the tools/list entry within its budget).
RENAMES = {
    "gamma_kn_m3": "submerged_unit_weight_kn_m3",
    "weight_kn": "submerged_weight_kn",
    "self_weight_depth_m": "self_weight_penetration_m",
}


# `stiffeners` field -> stiffened_caisson_installation argument.
STIFFENER_RENAMES = {
    "heights_m": "stiffener_heights_m",
    "width_m": "stiffener_width_m",
    "height_m": "stiffener_height_m",
}


def suction_caisson_installation(a):
    from digitalmodel.geotechnical import suction_caisson_installation as module

    args = {RENAMES.get(k, k): v for k, v in a.items() if k != "stiffeners"}
    if "stiffeners" in a:
        args.update({STIFFENER_RENAMES.get(k, k): v for k, v in a["stiffeners"].items()})
        r = asdict(module.stiffened_caisson_installation(**args))
        # Warnings are text the tool writes in its own words; not compared.
        r.pop("warnings")
        r["not_established"] = list(r["not_established"])
    else:
        r = asdict(module.suction_caisson_installation(**args))
    # The reference string is text, not compared.
    r.pop("reference")
    return r
