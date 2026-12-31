"""Parity adapter for the `padeye_check` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def padeye_check(a):
    from digitalmodel.lifting_lug import padeye_checks as pc

    layers = [pc.PlateLayer(p["radius_mm"], p["thickness_mm"], p.get("count", 1)) for p in a["plates"]]
    load, pin, hole = a["load_n"], a["pin_mm"], a["hole_mm"]
    out = {
        "total_thickness_mm": pc._thickness(layers),
        "bearing_stress_mpa": pc.padeye_bearing_stress(load, pin, layers),
        "pullout_shear_area_mm2": pc.padeye_pullout_shear_area(hole, layers),
        "net_tension_area_mm2": pc.padeye_net_tension_area(hole, layers),
        "plates": [
            {
                "radius_mm": layer.radius,
                "thickness_mm": layer.thickness,
                "count": layer.count,
                "load_n": pc.cheek_plate_load(load, layer.thickness, layers),
            }
            for layer in layers
        ],
    }
    return out
