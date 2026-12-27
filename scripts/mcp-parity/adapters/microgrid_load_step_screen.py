"""Parity adapter for the `microgrid_load_step_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def microgrid_load_step_screen(a):
    from digitalmodel.power.generation_screens import microgrid_load_step_screen as engine

    r = engine(**a)
    # Warnings, references, review and notice are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice")}
