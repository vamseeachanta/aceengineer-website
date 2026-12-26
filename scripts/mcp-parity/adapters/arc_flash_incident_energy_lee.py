"""Parity adapter for the `arc_flash_incident_energy_lee` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def arc_flash_incident_energy_lee(a):
    from digitalmodel.power.protection.arc_flash import arc_flash_incident_energy_lee as engine, as_dict

    r = as_dict(engine(**a))
    # Warnings, references, the equation-set label and the empty review block are text, not compared.
    # The voltage-range flag is renamed (in_ for within_): it is a method-range flag, not a pass or fail verdict.
    # Every other key is the Node result key.
    r["in_ieee_1584_voltage_range"] = r.pop("within_ieee_1584_voltage_range")
    return {k: v for k, v in r.items() if k not in ("warnings", "references", "equation_set", "review")}
