"""Parity adapter for the `scale_index` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

_IONS = ("na", "k", "mg", "ca", "sr", "ba", "fe", "cl", "so4", "hco3")
_OPTIONAL = ("ph", "co2_mole_fraction_gas", "density_g_ml")


def _or_none(x):
    return None if x is None or math.isnan(x) else x


def scale_index(a):
    from digitalmodel.production_chemistry import scale_si as s

    brine = s.BrineComposition(
        **{n: a.get(f"{n}_mg_l", 0.0) for n in _IONS},
        **{n: a[n] for n in _OPTIONAL if n in a},
        **({"tds": a["tds_mg_l"]} if "tds_mg_l" in a else {}),
    )
    res = s.saturation_indices(brine, a["temperature_f"], a["pressure_psia"])
    calcite = res["calcite"]
    gas = "f_co2_psia" in calcite.details
    return {
        "ionic_strength_mol_l": brine.ionic_strength(),
        "tds_mg_l": brine.tds_mg_l,
        "solution_density_g_ml": brine.solution_density_g_ml,
        "water_kg_per_l": res["halite"].details["water_kg_per_l"],
        "calcite_route": "gas_co2" if gas else "measured_ph",
        "f_co2_psia": calcite.details.get("f_co2_psia"),
        "estimated_ph": _or_none(calcite.details.get("estimated_ph")),
        "families": [
            {
                "family": f,
                "si": _or_none(res[f].si),
                "log10_iap": _or_none(res[f].log10_iap),
                "pk_cond": res[f].pk_cond,
            }
            for f in s.SCALE_FAMILIES
        ],
    }
