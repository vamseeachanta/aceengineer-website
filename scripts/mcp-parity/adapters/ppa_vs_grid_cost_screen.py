"""Parity adapter for the `ppa_vs_grid_cost_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def ppa_vs_grid_cost_screen(a):
    from digitalmodel.economics.ppa_vs_grid_screen import ppa_vs_grid_cost_screen as engine

    r = engine(**a)
    # The notice is text the tool writes in its method; every other key is the Node result key.
    return {k: v for k, v in r.items() if k != "notice"}
