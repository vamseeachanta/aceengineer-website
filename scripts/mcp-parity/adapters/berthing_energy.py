"""Parity adapter for the `berthing_energy` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def berthing_energy(a):
    from digitalmodel.tug.fendering import berthing_energy as engine

    r = engine(**a)
    return {
        "berthing_energy_kj": r.berthing_energy_kj,
        "fender_rated_energy_kj": r.fender_rated_energy_kj,
        "utilisation": r.utilisation,
        "adequate": r.adequate,
    }
