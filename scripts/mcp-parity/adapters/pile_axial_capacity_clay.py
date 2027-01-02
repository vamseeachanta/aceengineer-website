"""Parity adapter for the `pile_axial_capacity_clay` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def shaft_layers(length, su, tip_stress):
    # Feed digitalmodel weighted layers, independently of the closed-form integral.
    # At depth L*t^4 the stress is tip_stress*t^4. Including dz = 4 L t^3 dt,
    # each branch has degree <= 5, exact with three Gauss points per interval.
    node = math.sqrt(3 / 5)
    lo = 0.0
    layers = []
    for stress in (su, 4 * su, tip_stress):
        hi = min(1.0, (stress / tip_stress) ** 0.25)
        half = (hi - lo) / 2
        for x, weight in ((-node, 5 / 9), (0, 8 / 9), (node, 5 / 9)):
            t = lo + half * (1 + x)
            layers.append((4 * length * t**3 * half * weight, su, tip_stress * t**4))
        if hi == 1:
            break
        lo = hi
    return layers


def pile_axial_capacity_clay(a):
    from digitalmodel.geotechnical.pile_capacity import alpha_method_capacity_multilayer

    nc = {"Nc": a["bearing_capacity_factor"]} if "bearing_capacity_factor" in a else {}
    d, length = a["outside_diameter_m"], a["embedded_length_m"]
    su = a["undrained_shear_strength_kpa"]
    r = alpha_method_capacity_multilayer(
        d,
        shaft_layers(length, su, 2 * a["effective_overburden_kpa"]),
        **nc,
        **{k: a[k] for k in ("wall_thickness_m", "tip_condition") if k in a},
    )
    # unit: integrated kN to shaft-average kPa and fraction of Su.
    friction = r.skin_friction_kn / (math.pi * d * length)
    return {
        "total_capacity_kn": r.total_capacity_kn,
        "shaft_friction_kn": r.skin_friction_kn,
        "end_bearing_kn": r.end_bearing_kn,
        "alpha": friction / su,
        "unit_shaft_friction_kpa": friction,
        "tip_condition": r.tip_condition,
    }
