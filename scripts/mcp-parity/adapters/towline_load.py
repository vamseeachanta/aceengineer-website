"""Parity adapter for the `towline_load` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def towline_load(a):
    from digitalmodel.marine_operations.towing import TowEquipment, check_towing_gear
    from digitalmodel.tug.constants import GRAVITY_M_S2

    tf = 1000 * GRAVITY_M_S2  # unit: tonnes-force to newtons
    bp = a["continuous_bollard_pull_t"] * tf
    selected = a.get("selected_mbl_t")
    # Efficiency and leg capacity do not enter the returned outputs; without a chosen line, towline_ok is dropped.
    r = check_towing_gear(
        TowEquipment(bp, 1.0, (selected or 1.0) * tf, 1.0),
        benign_area=a["towing_area"] == "benign",
    )
    out = {
        "required_towline_mbl_t": r.required_mbl_n / tf,
        "required_bridle_leg_ulc_t": r.required_leg_ulc_n / tf,
    }
    if selected is not None:
        out["towline_strong_enough"] = r.towline_ok
    return out
