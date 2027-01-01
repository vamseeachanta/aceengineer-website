"""Parity adapter for the `current_drag` MCP tool: tool arguments -> digitalmodel -> Node result keys.

Not covered: zero current with roughness_ratio. The Node tool returns drag_coefficient null there
(DNV-RP-C205 6.7.1.5 needs Re > 1,000,000); digitalmodel returns its roughness Cd. No parity case
uses that input.
"""

from __future__ import annotations


def current_drag(a):
    from digitalmodel.current_loads.codes import dnv_cd_steady
    from digitalmodel.current_loads.loads import drag_per_metre, reynolds_number

    speed, diameter = a["current_speed_m_s"], a["diameter_m"]
    cd = a["drag_coefficient"] if "drag_coefficient" in a else dnv_cd_steady(a["roughness_ratio"])
    rho = {"rho": a["water_density_kg_m3"]} if "water_density_kg_m3" in a else {}
    nu = {"nu": a["kinematic_viscosity_m2_s"]} if "kinematic_viscosity_m2_s" in a else {}
    return {
        "drag_n_per_m": drag_per_metre(speed, diameter, cd, **rho),
        "drag_coefficient": cd,
        "reynolds_number": reynolds_number(speed, diameter, **nu),
    }
