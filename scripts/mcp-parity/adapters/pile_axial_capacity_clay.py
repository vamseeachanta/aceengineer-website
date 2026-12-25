"""Parity adapter for the `pile_axial_capacity_clay` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pile_axial_capacity_clay(a):
    from digitalmodel.geotechnical.pile_capacity import alpha_method_capacity

    nc = {"Nc": a["bearing_capacity_factor"]} if "bearing_capacity_factor" in a else {}
    r = alpha_method_capacity(
        a["outside_diameter_m"],
        a["embedded_length_m"],
        a["undrained_shear_strength_kpa"],
        a["effective_overburden_kpa"],
        **nc,
        **{k: a[k] for k in ("wall_thickness_m", "tip_condition") if k in a},
    )
    return {
        "total_capacity_kn": r.total_capacity_kn,
        "shaft_friction_kn": r.skin_friction_kn,
        "end_bearing_kn": r.end_bearing_kn,
        "alpha": r.alpha,
        "unit_shaft_friction_kpa": r.unit_skin_friction_kpa,
        "tip_condition": r.tip_condition,
    }
