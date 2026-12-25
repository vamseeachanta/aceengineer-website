"""Parity adapter for the `pipe_embedment` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_embedment(a):
    from digitalmodel.geotechnical.pipe_embedment import static_embedment, touchdown_embedment

    soil = {k: a[k] for k in ("diameter_m", "submerged_weight_kn_per_m", "gamma_submerged_kn_per_m3", "drainage",
                              "su_mudline_kpa", "su_gradient_kpa_per_m", "friction_angle_deg") if k in a}
    s = static_embedment(**soil)
    out = {
        "static_embedment_m": s.penetration_m,
        "static_z_over_d": s.z_over_d,
        "static_resistance_kn_per_m": s.resistance_kn_per_m,
        "as_laid_embedment_m": None,
        "as_laid_z_over_d": None,
        "as_laid_resistance_kn_per_m": None,
        "lay_factor": None,
        "minimum_lay_tension_kn": None,
    }
    if "lay_tension_kn" in a:
        t = touchdown_embedment(**soil, bending_stiffness_knm2=a["bending_stiffness_knm2"],
                                lay_tension_kn=a["lay_tension_kn"])
        out.update(as_laid_embedment_m=t.penetration_m, as_laid_z_over_d=t.z_over_d,
                   as_laid_resistance_kn_per_m=t.resistance_kn_per_m, lay_factor=t.lay_factor,
                   minimum_lay_tension_kn=t.minimum_lay_tension_kn)
    return out
