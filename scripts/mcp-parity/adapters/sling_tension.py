"""Parity adapter for the `sling_tension` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def sling_tension(a):
    from digitalmodel.specialized.rigging.statics import calculate_two_leg_sling_forces

    r = calculate_two_leg_sling_forces(a["load_kn"], a["angle_from_vertical_deg"])
    # digitalmodel keeps the input force unit, so kN in gives kN out.
    return {
        "tension_per_leg_kn": r.tension_per_leg,
        "vertical_force_per_leg_kn": r.vertical_force_per_leg,
        "left_horizontal_force_kn": r.left_horizontal_force,
        "right_horizontal_force_kn": r.right_horizontal_force,
    }
