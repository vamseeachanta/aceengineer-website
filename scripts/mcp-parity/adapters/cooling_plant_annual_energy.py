"""Parity adapter for the `cooling_plant_annual_energy` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def cooling_plant_annual_energy(a):
    from digitalmodel.power.datacenter.cooling_plant_annual import cooling_plant_annual_energy as engine

    r = engine(**a)
    # Warnings and method references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "method_references")}
