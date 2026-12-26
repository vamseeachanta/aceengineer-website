"""Parity adapter for the `plane_stress_state` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def plane_stress_state(a):
    from dataclasses import asdict

    from digitalmodel.structural.stress.plane_stress import plane_stress_state as engine

    r = asdict(engine(**a))
    # Warnings, method and references are text, not compared; every other field is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "method", "references")}
