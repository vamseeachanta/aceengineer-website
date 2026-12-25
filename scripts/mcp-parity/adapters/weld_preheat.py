"""Parity adapter for the `weld_preheat` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

_ELEMENTS = ("C", "Mn", "Cr", "Mo", "V", "Ni", "Cu", "Si", "B", "Nb", "Ti")


def weld_preheat(a):
    from digitalmodel.materials.weld_preheat import weld_preheat as engine

    composition = {el: a[f"{el.lower()}_pct"] for el in _ELEMENTS if f"{el.lower()}_pct" in a}
    r = engine(
        composition,
        plate_thickness_mm=a["plate_thickness_mm"],
        heat_input_kj_per_mm=a["heat_input_kj_per_mm"],
        diffusible_hydrogen_ml_per_100g=a["diffusible_hydrogen_ml_per_100g"],
        method=a.get("method", "en1011-2-cet"),
    )
    return {
        "ce_iiw": r.ce_iiw,
        "pcm": r.pcm,
        "cet": r.cet,
        "min_preheat_c": r.min_preheat_c,
        # The minimum interpass temperature is the preheat (digitalmodel interpass_range text).
        "min_interpass_c": r.min_preheat_c,
        "preheat_terms_c": {f"{k}_term_c": v for k, v in r.terms_c.items()},
        "governing_parameter": r.governing_parameter,
        "in_method_range": r.within_validity,
        "notes": list(r.notes),
    }
