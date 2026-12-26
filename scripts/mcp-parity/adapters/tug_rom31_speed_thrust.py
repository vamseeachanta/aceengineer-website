"""Parity adapter for the `tug_rom31_speed_thrust` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def tug_rom31_speed_thrust(a):
    from digitalmodel.tug.rom31_speed_thrust import ahead_thrust_at_speed as engine

    r = engine(propeller=a["propeller"], speed_fraction=a["speed_fraction"],
               bollard_pull_t=a.get("bollard_pull_t"))
    band = r["band_percent"]
    return {
        "propeller": r["propeller"],
        "legend": r["legend"],
        "speed_percent": r["speed_percent"],
        "zero_speed_thrust_percent": r["zero_speed_thrust_percent"],
        "thrust_percent": r["thrust_percent"],
        "fraction_of_own_bollard_pull": r["fraction_of_own_bollard_pull"],
        "thrust_t": r["thrust_t"],
        "uncertainty_percent": r["uncertainty_percent"],
        "band_percent_low": None if band is None else band[0],
        "band_percent_high": None if band is None else band[1],
        "status": r["status"],
    }
