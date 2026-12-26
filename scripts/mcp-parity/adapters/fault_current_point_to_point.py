"""Parity adapter for the `fault_current_point_to_point` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def fault_current_point_to_point(a):
    from digitalmodel.power.protection.fault_current import as_dict, fault_current_point_to_point as engine

    r = as_dict(engine(**a))
    # Warnings and references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "references")}
