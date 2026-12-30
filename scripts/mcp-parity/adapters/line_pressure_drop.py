"""Parity adapter for the `line_pressure_drop` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def line_pressure_drop(a):
    from digitalmodel.process_piping.floater_screen import line_pressure_drop as engine

    r = engine(**a)
    check = r["velocity_check"]
    keys = (
        "velocity_m_s", "reynolds", "regime", "friction_factor", "swamee_jain_friction_factor",
        "swamee_jain_spread_percent", "friction_head_m", "minor_head_m", "head_loss_m",
        "elevation_change_m", "total_head_m", "pressure_drop_kpa", "total_pressure_drop_kpa",
    )
    out = {key: r[key] for key in keys}
    # Both engine branches use 64/Re in laminar flow. There is no second method to compare.
    if r["regime"] == "laminar":
        out["swamee_jain_friction_factor"] = None
        out["swamee_jain_spread_percent"] = None
    out["velocity_check_status"] = check["status"]
    out["velocity_limit_m_s"] = check.get("limit_m_s")
    out["velocity_utilisation"] = check.get("utilisation")
    return out
