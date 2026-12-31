"""Parity adapter for the `water_injection_power` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def water_injection_power(a):
    """Accept finite real duties in (0, 50,000] m³/h, (0, 2,000] bar and (0, 1] efficiency."""
    from digitalmodel.common.validate import in_range, positive
    from digitalmodel.field_development.facility_sizing import water_injection_pump_power

    # Validate before unit conversion can turn a boolean into a number.
    flow = in_range("flow_m3_h", a["flow_m3_h"], 0, 50_000, low_inclusive=False)
    pressure = in_range("pressure_rise_bar", a["pressure_rise_bar"], 0, 2_000, low_inclusive=False)
    efficiency = in_range("pump_efficiency", a["pump_efficiency"], 0, 1, low_inclusive=False)
    # Unit conversions only: m3/h to m3/s (3600 s per h) and bar to Pa (1 bar = 1e5 Pa).
    r = water_injection_pump_power(
        flow_m3_s=flow / 3600.0,
        pressure_rise_pa=pressure * 1e5,
        efficiency=efficiency,
    )
    return {
        "flow_m3_h": flow,
        "pressure_rise_bar": pressure,
        "pump_efficiency": efficiency,
        "hydraulic_power_kw": positive("hydraulic_power_kw", r.hydraulic_power_kw),
        "shaft_power_kw": r.shaft_power_kw,
    }
