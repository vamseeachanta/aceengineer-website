"""Parity adapter for the `plane_stress_state` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def plane_stress_state(a):
    from dataclasses import asdict

    from digitalmodel.structural.stress.plane_stress import plane_stress_state as engine

    # The tool names the turn element_angle_deg: angle_deg already has another meaning in the shared report labels.
    args = {("angle_deg" if k == "element_angle_deg" else k): v for k, v in a.items()}
    r = asdict(engine(**args))
    # Warnings, method and references are text, not compared; every other field is the Node result key.
    return {("element_angle_deg" if k == "angle_deg" else k): v
            for k, v in r.items() if k not in ("warnings", "method", "references")}
