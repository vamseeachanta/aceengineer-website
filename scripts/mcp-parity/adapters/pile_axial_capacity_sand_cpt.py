"""Parity adapter for the `pile_axial_capacity_sand_cpt` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pile_axial_capacity_sand_cpt(a):
    from digitalmodel.geotechnical.pile_axial_cpt import unified_axial_capacity as engine

    a = dict(a)
    profile = (a.pop("depth_m"), a.pop("qc_kpa"), a.pop("sigma_v_kpa"))
    r = engine(*profile, **a)
    # source and limits are text, not compared.
    return {
        "load_direction": r.load_direction,
        "shaft_kn": r.shaft_kn,
        "base_kn": r.base_kn,
        "total_kn": r.total_kn,
        "plug_length_ratio": r.plug_length_ratio,
        "effective_area_ratio": r.effective_area_ratio,
        "qp_kpa": r.qp_kpa,
    }
