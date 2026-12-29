"""Parity adapter for the `lateral_pile_response` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool layer field names to the digitalmodel case-spec layer names.
LAYER_NAMES = {"gamma_kn_m3": "effective_unit_weight_kn_m3", "k_kn_m3": "subgrade_modulus_kn_m3"}


def lateral_pile_response(a):
    from digitalmodel.geotechnical.lateral_pile_cases import run_lateral_pile_case

    spec = {
        "geometry": {key: a[key] for key in ("diameter_m", "embedded_length_m", "ei_kn_m2")},
        "soil": {"method": a["soil_method"],
                 "layers": [{LAYER_NAMES.get(key, key): value for key, value in layer.items()}
                            for layer in a["layers"]]},
        "load_case": {"head_shear_kn": a["head_shear_kn"], "head_moment_kn_m": a.get("head_moment_kn_m", 0.0),
                      "cyclic": False},
    }
    r = run_lateral_pile_case(spec)
    keys = ("head_displacement_m", "max_moment_kn_m", "max_moment_depth_m", "iterations", "residual_kn",
            "force_balance_kn", "moment_balance_kn_m")
    return {key: r[key] for key in keys}
