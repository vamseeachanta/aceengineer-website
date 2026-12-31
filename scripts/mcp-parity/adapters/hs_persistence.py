"""Parity adapter for the `hs_persistence` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def hs_persistence(a):
    from digitalmodel.weather_window.persistence import hs_persistence as screen

    kwargs = {"k": a["k"], "lam": a["lam_m"], "h_t": a["h_t_m"]}
    if "x" in a:
        kwargs["x"] = a["x"]
    r = screen(**kwargs)
    keys = ("P_below", "tau_calm_mean_days", "tau_storm_mean_days", "x", "calm_duration_cdf")
    return {key: r[key] for key in keys}
