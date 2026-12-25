"""Parity adapter for the `wave_number` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def wave_number(a):
    from digitalmodel.hydrodynamics.diffraction.long_wave_limits import wavenumber

    # unit: the tool takes the period in s; digitalmodel takes omega in rad/s.
    omega = 2 * math.pi / a["period_s"]
    gravity = {"gravity": a["gravity_m_s2"]} if "gravity_m_s2" in a else {}
    return {"wave_number_rad_per_m": wavenumber(omega, a["water_depth_m"], **gravity)}
