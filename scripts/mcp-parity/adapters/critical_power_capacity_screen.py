"""Parity adapter for the `critical_power_capacity_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def critical_power_capacity_screen(a):
    from digitalmodel.power.datacenter.critical_power_capacity import critical_power_capacity_screen as engine

    # The tool takes derating factors as a list of {name, factor}; the engine takes a name -> factor mapping.
    derating = {d["name"]: d["factor"] for d in a.get("derating_factors", [])} or None
    args = {k: v for k, v in a.items() if k != "derating_factors"}
    r = engine(derating_factors=derating, **args)
    # Warnings, notice, review and references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "notice", "review", "references")}
