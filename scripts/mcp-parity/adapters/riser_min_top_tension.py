"""Parity adapter for the `riser_min_top_tension` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def riser_min_top_tension(a):
    from digitalmodel.drilling_riser.assembly import minimum_top_tension_16q, tensioner_system_factor
    from digitalmodel.drilling_riser.schedule_assembly import _KG_TO_KN as kg_to_kn
    from digitalmodel.drilling_riser.schedule_assembly import SEAWATER_DENSITY_KG_M3
    from digitalmodel.drilling_riser.stackup import F_BT_DEFAULT, F_WT_DEFAULT, minimum_slip_ring_tension

    # unit: the mud density in kg/m3 and the bore as a diameter, converted with the constants of schedule_assembly
    # (its seawater density too, which the tool fixes).
    area = math.pi * a["internal_diameter_m"] ** 2 / 4
    dm = a["mud_density_kg_m3"] * kg_to_kn
    dw = SEAWATER_DENSITY_KG_M3 * kg_to_kn
    f_wt = a.get("f_wt", F_WT_DEFAULT)
    f_bt = a.get("f_bt", F_BT_DEFAULT)
    n_units = a["n_tensioners"]
    n_fail = 1  # the tool fixes one tensioner lost
    efficiency = a["efficiency"]
    fleet = a.get("fleet_angle_factor", 1.0)

    t_srmin = minimum_slip_ring_tension(
        submerged_weight_kn=a["steel_submerged_weight_kn"],
        buoyancy_uplift_kn=a["buoyancy_uplift_kn"],
        internal_area_m2=area,
        mud_density_kn_m3=dm,
        mud_column_m=a["mud_column_m"],
        seawater_density_kn_m3=dw,
        seawater_column_m=a["seawater_column_m"],
        f_wt=f_wt,
        f_bt=f_bt,
    )
    # The contents term alone: the same function with no steel and no buoyancy.
    contents = minimum_slip_ring_tension(0.0, 0.0, area, dm, a["mud_column_m"], dw, a["seawater_column_m"], f_wt, f_bt)
    return {
        "slip_ring_tension_kn": t_srmin,
        "contents_kn": contents,
        "tensioner_system_factor": tensioner_system_factor(n_units, n_fail, efficiency),
        "minimum_top_tension_kn": minimum_top_tension_16q(
            t_srmin, n_units=n_units, n_fail=n_fail, efficiency=efficiency, fleet_angle_factor=fleet
        ),
        "top_tension_none_lost_kn": minimum_top_tension_16q(
            t_srmin, n_units=n_units, n_fail=0, efficiency=efficiency, fleet_angle_factor=fleet
        ),
    }
