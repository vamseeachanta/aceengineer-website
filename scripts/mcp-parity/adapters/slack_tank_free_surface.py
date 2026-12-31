"""Parity adapter for the `slack_tank_free_surface` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def slack_tank_free_surface(a):
    from digitalmodel.naval_architecture.free_surface_screen import slack_tank_free_surface_screen as engine

    r = engine(**a)
    # The warnings, limits, method sentence and units are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("method", "warnings", "limits", "units")}
