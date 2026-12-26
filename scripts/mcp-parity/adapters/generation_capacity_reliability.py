"""Parity adapter for the `generation_capacity_reliability` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def generation_capacity_reliability(a):
    from digitalmodel.power.generation_screens import generation_capacity_reliability as engine

    r = engine(**a)
    # Warnings, references, review and notice are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice")}
