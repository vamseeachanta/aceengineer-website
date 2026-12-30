"""Parity adapter for the `water_injection_power` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def water_injection_power(a):
    from digitalmodel.field_development.facility_sizing import water_injection_pump_power

    # Unit conversions only: m3/h to m3/s (3600 s per h) and bar to Pa (1 bar = 1e5 Pa).
    r = water_injection_pump_power(
        flow_m3_s=a["flow_m3_h"] / 3600.0,
        pressure_rise_pa=a["pressure_rise_bar"] * 1e5,
        efficiency=a["pump_efficiency"],
    )
    return {
        "flow_m3_h": a["flow_m3_h"],
        "pressure_rise_bar": a["pressure_rise_bar"],
        "pump_efficiency": a["pump_efficiency"],
        "hydraulic_power_kw": r.hydraulic_power_kw,
        "shaft_power_kw": r.shaft_power_kw,
    }
