"""Parity adapter for the `mudmat_bearing_capacity` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def mudmat_bearing_capacity(a):
    from digitalmodel.geotechnical.mudmat import mudmat_bearing_capacity as engine

    r = engine(**a)
    return {
        "vertical_capacity_kn": r.vertical_capacity_kn,
        "sliding_capacity_kn": r.sliding_capacity_kn,
        "ultimate_bearing_pressure_kpa": r.q_ult_kpa,
        "effective_width_m": r.effective_width_m,
        "effective_length_m": r.effective_length_m,
        "effective_area_m2": r.effective_area_m2,
        "bearing_factors": {"nc": r.Nc, "nq": r.Nq, "ngamma": r.Ngamma},
        "shape_factors": r.shape_factors,
        "depth_factors": r.depth_factors,
        "inclination_factors": r.inclination_factors,
    }
