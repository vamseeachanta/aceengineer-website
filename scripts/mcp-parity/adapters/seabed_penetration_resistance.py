"""Parity adapter for the `seabed_penetration_resistance` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def seabed_penetration_resistance(a):
    from digitalmodel.geotechnical.seabed_nonlinear_soil import (
        bearing_factor,
        initial_penetration_curve,
        ultimate_penetration_resistance_kn_per_m,
    )

    soil = {"contact_diameter_m": a["contact_diameter_m"], "su_mudline_kpa": a["su_mudline_kpa"],
            "su_gradient_kpa_per_m": a["su_gradient_kpa_per_m"], "a": a["bearing_a"], "b": a["bearing_b"]}
    curve = initial_penetration_curve(penetrations_m=[a["pipe_penetration_m"]], k_max=a["k_max"], **soil)
    return {
        "bearing_factor": bearing_factor(a["pipe_penetration_m"] / a["contact_diameter_m"], a=a["bearing_a"], b=a["bearing_b"]),
        "ultimate_resistance_kn_per_m": ultimate_penetration_resistance_kn_per_m(penetration_m=a["pipe_penetration_m"], **soil),
        "resistance_kn_per_m": float(curve["resistance_kn_per_m"][0]),
        "secant_stiffness_kpa": float(curve["secant_stiffness_kpa"][0]),
    }
