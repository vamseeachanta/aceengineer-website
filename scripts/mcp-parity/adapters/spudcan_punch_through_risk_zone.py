"""Parity adapter for the `spudcan_punch_through_risk_zone` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def spudcan_punch_through_risk_zone(a):
    from digitalmodel.geotechnical.spudcan_punch_through_risk import punch_through_risk_zone

    r = punch_through_risk_zone(**a)
    return {key: r[key] for key in ("fs", "rp", "zone", "risk", "strong_over_weak", "notes")}
