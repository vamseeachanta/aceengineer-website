"""Parity adapter for the `interconnection_queue_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def interconnection_queue_screen(a):
    from digitalmodel.economics.interconnection_queue_screen import interconnection_queue_screen as engine

    r = engine(**a)
    # Method, warnings and notice are text the tool writes outside its result; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("method", "warnings", "notice")}
