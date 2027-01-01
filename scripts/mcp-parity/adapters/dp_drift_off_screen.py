"""Parity adapter for the `dp_drift_off_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def dp_drift_off_screen(a):
    """Pass finite SI scalars to the engine, which validates all nine fields."""
    from digitalmodel.drilling_riser.drift_off import drift_off_kinematics

    k = drift_off_kinematics(**a)
    # After the deadline the engine substitutes x0 for the start offset. The same
    # trajectory at loss gives the original threshold, independent of elapsed time.
    at_loss = drift_off_kinematics(**{**a, "t_now_s": 0.0}) if a.get("t_now_s", 0) else k

    # JSON carries no infinity: the tool returns null where the engine returns math.inf (station held).
    def finite_or_none(value):
        return None if math.isinf(value) else value

    return {
        "f_net_n": k.f_net_n,
        "time_to_limit_s": finite_or_none(k.time_to_limit_s),
        "point_of_disconnect_m": at_loss.point_of_disconnect_m,
        "lead_time_margin_s": finite_or_none(k.lead_time_margin_s),
        "status": k.status,
    }
