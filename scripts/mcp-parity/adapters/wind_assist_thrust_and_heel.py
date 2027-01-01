"""Parity adapter for the `wind_assist_thrust_and_heel` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def wind_assist_thrust_and_heel(a):
    from digitalmodel.wind_propulsion.thrust_heel import thrust_and_heel_screen

    r = thrust_and_heel_screen(**a)
    # Warnings and limits are text, not compared; every other field is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "limits")}
