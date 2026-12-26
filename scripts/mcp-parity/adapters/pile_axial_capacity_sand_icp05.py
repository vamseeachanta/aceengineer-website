"""Parity adapter for the `pile_axial_capacity_sand_icp05` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pile_axial_capacity_sand_icp05(a):
    from digitalmodel.geotechnical.pile_axial_icp05 import icp05_axial_capacity as engine

    a = dict(a)
    profile = (a.pop("depth_m"), a.pop("qc_kpa"), a.pop("sigma_v_kpa"))
    if a.get("inner_diameter_m", 0) == 0:
        a.pop("relative_density", None)  # the tool ignores Dr for a closed-ended pile and warns
    r = engine(*profile, **a)
    # source and limits are text, not compared.
    return {
        "load_direction": r.load_direction,
        "shaft_kn": r.shaft_kn,
        "base_kn": r.base_kn,
        "total_kn": r.total_kn,
        "plugged": r.plugged,
        "equivalent_radius_m": r.equivalent_radius_m,
        "qc_avg_kpa": r.qc_avg_kpa,
        "delta_f_deg": r.delta_f_deg,
    }
