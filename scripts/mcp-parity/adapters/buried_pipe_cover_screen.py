"""Parity adapter for the `buried_pipe_cover_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys.

The engine returns the quantities as a map keyed by item; the tool returns them as a list of
``{item, volume_per_km_m3}`` in the same order. The adapter changes that shape only, and drops the warnings and
assumptions, which the tool returns beside the result.
"""

from __future__ import annotations


def buried_pipe_cover_screen(a):
    from digitalmodel.subsea.pipeline.cover_screen import buried_pipe_cover_screen as engine

    r = engine(**a)
    out = {k: v for k, v in r.items() if k not in ("warnings", "assumptions", "quantities_per_km_m3")}
    out["quantities_per_km"] = [
        {"item": k, "volume_per_km_m3": v} for k, v in r["quantities_per_km_m3"].items()
    ]
    return out
