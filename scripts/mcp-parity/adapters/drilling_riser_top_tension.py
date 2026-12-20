"""Parity adapter for the `drilling_riser_top_tension` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

G = 9.80665  # unit: kg/m3 -> kN/m3 is x g / 1000


def drilling_riser_top_tension(a):
    from digitalmodel.drilling_riser.assembly import minimum_top_tension_16q, tensioner_system_factor
    from digitalmodel.drilling_riser.stackup import F_BT_DEFAULT, F_WT_DEFAULT, minimum_slip_ring_tension

    f_wt, f_bt = F_WT_DEFAULT, F_BT_DEFAULT
    fleet = a.get("fleet_factor", 1.0)
    t_sr = minimum_slip_ring_tension(
        submerged_weight_kn=a["flooded_weight_kn"],
        buoyancy_uplift_kn=a["buoyancy_kn"],
        # unit: the tool takes the bore; digitalmodel takes its area.
        internal_area_m2=math.pi * a["bore_m"] ** 2 / 4,
        mud_density_kn_m3=a["mud_kg_m3"] * G / 1000,
        mud_column_m=a["mud_column_m"],
        seawater_density_kn_m3=a["seawater_kg_m3"] * G / 1000,
        seawater_column_m=a["sea_column_m"],
        f_wt=f_wt,
        f_bt=f_bt,
    )
    n, rf = a["tensioners"], a["efficiency"]
    return {
        "slip_ring_tension_min_kn": t_sr,
        "tensioner_factor_all_units": tensioner_system_factor(n, 0, rf),
        "tensioner_factor_one_lost": tensioner_system_factor(n, 1, rf),
        "top_tension_all_units_kn": minimum_top_tension_16q(t_sr, n_units=n, n_fail=0, efficiency=rf, fleet_angle_factor=fleet),
        "top_tension_one_lost_kn": minimum_top_tension_16q(t_sr, n_units=n, n_fail=1, efficiency=rf, fleet_angle_factor=fleet),
        "f_wt": f_wt,
        "f_bt": f_bt,
        "fleet_factor": fleet,
    }
