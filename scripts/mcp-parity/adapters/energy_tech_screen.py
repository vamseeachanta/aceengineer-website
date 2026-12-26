"""Parity adapter for the `energy_tech_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def energy_tech_screen(a):
    from digitalmodel.economics.energy_tech_screen import energy_tech_screen as engine

    r = engine(**a)
    # Method, notice and review are text the tool writes in its envelope; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("method", "screening_notice", "review")}
