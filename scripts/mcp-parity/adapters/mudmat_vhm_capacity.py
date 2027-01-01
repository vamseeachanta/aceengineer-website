"""Parity adapter for the `mudmat_vhm_capacity` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

SOIL_KEYS = ("submerged_unit_weight_kn_m3", "su_gradient_kpa_per_m", "friction_angle_deg")


def _finite(value):
    return value if isinstance(value, float) and math.isfinite(value) or isinstance(value, int) else None


def mudmat_vhm_capacity(a):
    from digitalmodel.geotechnical.mudmat_vhm import _capacity, _skirt_side_resistance, evaluate_case

    geometry = {k: a[k] for k in ("width_b_m", "length_l_m", "embedment_depth_m")}
    if "skirt_side_resistance" in a:
        geometry["skirt_side_resistance"] = a["skirt_side_resistance"]
    # The tool takes the drainage from the strength given; with a gradient its su is the mudline value.
    soil = {k: a[k] for k in SOIL_KEYS if k in a}
    soil["condition"] = "drained" if "friction_angle_deg" in a else "undrained"
    if "undrained_shear_strength_kpa" in a:
        key = "su_mudline_kpa" if "su_gradient_kpa_per_m" in a else "undrained_shear_strength_kpa"
        soil[key] = a["undrained_shear_strength_kpa"]
    load = {"name": "l", "vertical_kn": a["vertical_load_kn"], "horizontal_kn": a.get("horizontal_load_kn", 0.0),
            "moment_knm": a.get("moment_knm", 0.0), "moment_other_axis_knm": a.get("moment_other_axis_knm", 0.0)}
    if "torsion_knm" in a:
        load["torsion_knm"] = a["torsion_knm"]
    case = {"case_id": "c", "geometry": geometry, "soil": soil, "load_case": load, "method": "m"}
    if "resistance_factors" in a:
        case["resistance_factors"] = a["resistance_factors"]
    r = evaluate_case(case)
    overturns = r["governing"].startswith("overturning")
    cap = None if overturns else _capacity(geometry, soil, load["vertical_kn"], load["horizontal_kn"],
                                           load["moment_knm"], load["moment_other_axis_knm"])
    out = {
        "bearing_utilisation": _finite(r["bearing_utilisation"]),
        "sliding_utilisation": _finite(r["sliding_utilisation"]),
        "governing_check": r["governing"],
        "vertical_capacity_kn": None if cap is None else cap.vertical_capacity_kn,
        "sliding_capacity_kn": None if cap is None else cap.sliding_capacity_kn,
        "skirt_resistance_kn": _skirt_side_resistance(geometry, soil),
        "eccentricity_ratio_b": r["eccentricity_ratio"],
        "eccentricity_ratio_l": r["eccentricity_ratio_l"],
    }
    if "torsion_sliding_utilisation" in r:
        out["torsion_sliding_utilisation"] = r["torsion_sliding_utilisation"]
    if "status_factored" in r:
        out.update(bearing_utilisation_factored=_finite(r["bearing_utilisation_factored"]),
                   sliding_utilisation_factored=_finite(r["sliding_utilisation_factored"]),
                   factored_pass_fail=r["status_factored"], resistance_factor_source=r["resistance_factor_source"])
    return out
