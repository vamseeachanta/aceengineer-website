"""Parity adapter for the `weather_window` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def weather_window(a):
    from digitalmodel.weather_window.workflow import assess_weather_window

    r = assess_weather_window(
        a["hs_series_m"],
        a["hs_limit_m"],
        a["required_duration_hours"],
        a["time_step_hours"],
        a.get("required_workability_pct"),
    )
    return {
        "pass_fail": str(r["screening_status"]).upper(),
        "operation_fits_a_window": r["operation_fits_window"],
        "workability_pct": r["workability_pct"],
        "calm_hours_pct": r["calm_hours_pct"],
        "workability_basis": r["workability_basis"],
        "record_hours": r["record_hours"],
        "number_of_windows": r["num_windows"],
        # The MCP reply lists the first 20, including short runs.
        "windows": r["windows"][:20],
        "number_of_windows_long_enough": r["num_viable_windows"],
        "longest_window_hours": r["longest_window_hours"],
        "mean_window_hours": r["mean_window_hours"],
        "p10_window_hours": r["p10_window_hours"],
        "p90_window_hours": r["p90_window_hours"],
    }
