"""Parity adapter for the `stiffened_caisson_installation` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

from dataclasses import asdict

# Tool argument -> digitalmodel argument (shorter names keep the tools/list entry within its budget).
RENAMES = {
    "su_dss_0_kpa": "su_dss_mudline_kpa",
    "su_dss_k_kpa_m": "su_dss_gradient_kpa_m",
    "su_av_0_kpa": "su_av_mudline_kpa",
    "su_av_k_kpa_m": "su_av_gradient_kpa_m",
    "gamma_kn_m3": "submerged_unit_weight_kn_m3",
    "weight_kn": "submerged_weight_kn",
    "su_r_kpa": "su_remoulded_upper_kpa",
    "ring_heights_m": "stiffener_heights_m",
    "ring_width_m": "stiffener_width_m",
    "ring_height_m": "stiffener_height_m",
    "nc_ring": "nc_stiffener",
    "plug_stand_m": "plug_stand_depth_m",
    "self_weight_depth_m": "self_weight_penetration_m",
}


def stiffened_caisson_installation(a):
    from digitalmodel.geotechnical.suction_caisson_installation import (
        stiffened_caisson_installation as engine,
    )

    r = asdict(engine(**{RENAMES.get(k, k): v for k, v in a.items()}))
    # Text the engine writes, not compared: warnings, the not-established list and the reference.
    for key in ("warnings", "not_established", "reference"):
        r.pop(key)
    return r
