"""Parity adapter for the `riser_top_tension` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def riser_top_tension(a):
    from digitalmodel.drilling_riser.assembly import (
        minimum_top_tension_16q,
        tensioner_system_factor,
    )
    # F_WT_DEFAULT / F_BT_DEFAULT: the factors the tool uses when f_wt or f_bt is not given.
    from digitalmodel.drilling_riser.stackup import F_BT_DEFAULT, F_WT_DEFAULT, minimum_slip_ring_tension

    slip_ring = minimum_slip_ring_tension(
        a["weight_kn"],
        a["buoyancy_kn"],
        a["bore_area_m2"],
        a["mud_kn_m3"],
        a["mud_column_m"],
        a["water_kn_m3"],
        a["water_column_m"],
        f_wt=a.get("f_wt", F_WT_DEFAULT),
        f_bt=a.get("f_bt", F_BT_DEFAULT),
    )
    n = a["tensioners"]
    chain = {"efficiency": a["efficiency"]}
    if "fleet_factor" in a:
        chain["fleet_angle_factor"] = a["fleet_factor"]
    return {
        "slip_ring_tension_kn": slip_ring,
        "tensioner_system_factor": tensioner_system_factor(n, a["n_lost"], a["efficiency"]),
        "minimum_top_tension_kn": minimum_top_tension_16q(slip_ring, n_units=n, n_fail=a["n_lost"], **chain),
        "minimum_top_tension_no_unit_lost_kn": minimum_top_tension_16q(slip_ring, n_units=n, n_fail=0, **chain),
        "minimum_top_tension_one_unit_lost_kn": (
            minimum_top_tension_16q(slip_ring, n_units=n, n_fail=1, **chain) if n > 1 else None
        ),
    }
