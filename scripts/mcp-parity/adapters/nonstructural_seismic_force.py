"""Parity adapter for the `nonstructural_seismic_force` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def nonstructural_seismic_force(a):
    from digitalmodel.structural.equipment_support import nonstructural_seismic_force as engine

    r = engine(**a)
    # Edition text and notes are text, not compared.
    return {k: v for k, v in r.items() if k not in ("edition_basis", "notes")}
