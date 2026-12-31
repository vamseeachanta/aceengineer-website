"""Parity adapter for the `box_hydro_coefficients` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def box_hydro_coefficients(a):
    from digitalmodel.infrastructure.base_solvers.hydrodynamics.box_hydro_coefficients import (
        box_hydro_coefficients as box,
    )

    r = box(**a)
    drag, added, inertia = r["drag"], r["added_mass"], r["mass_inertia"]
    out = {}
    for axis in "xyz":
        out[f"ad_{axis}_m2"] = drag["Ad"][axis]
        out[f"cds_{axis}"] = drag["CDS"][axis]
        out[f"cd_splash_{axis}"] = drag["Cd_splash"][axis]
        out[f"ca_plate_{axis}"] = added["CA_plate"][axis]
        out[f"lambda_{axis}"] = added["lambda"][axis]
        out[f"added_mass_{axis}_te"] = added["A"][axis]
        out[f"ca_{axis}"] = added["Ca"][axis]
        out[f"added_inertia_{axis}_te_m2"] = added["dI"][axis]
        out[f"carot_{axis}"] = added["CArot"][axis]
        out[f"i_centre_{axis}_te_m2"] = inertia["I_centre"][axis]
        out[f"i_bottom_{axis}_te_m2"] = inertia["I_bottom"][axis]
    return out
