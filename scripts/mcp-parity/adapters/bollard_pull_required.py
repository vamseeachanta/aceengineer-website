"""Parity adapter for the `bollard_pull_required` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def bollard_pull_required(a):
    from digitalmodel.tug.bollard_pull import WindPart, required_bollard_pull

    r = required_bollard_pull(**{**a, "wind_parts": [WindPart(**p) for p in a["wind_parts"]]})
    return {
        "wind_force_tf": r.wind_t,
        "current_force_tf": r.current_t,
        "wave_drift_force_tf": r.wave_drift_t,
        "tow_force_tf": r.tow_force_t,
        "required_bollard_pull_tf": r.required_bp_t,
    }
