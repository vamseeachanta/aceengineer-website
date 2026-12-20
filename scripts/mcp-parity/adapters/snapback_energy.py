"""Parity adapter for the `snapback_energy` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def snapback_energy(a):
    from digitalmodel.tug.towline import snapback_recoil_energy

    return {"stored_energy_kj": snapback_recoil_energy(
        a["line_load_t"], a["line_length_m"], a["line_mbl_t"],
        a["elongation_at_break_percent"] / 100)}  # unit: percent to fraction
