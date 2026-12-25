"""Parity adapter for the `weld_preheat` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

ELEMENTS = ("C", "Mn", "Cr", "Mo", "V", "Ni", "Cu", "Si", "B", "Nb", "Ti")


def weld_preheat(a):
    from digitalmodel.materials.weld_preheat import weld_preheat as engine

    composition = {e: a[f"{e.lower()}_pct"] for e in ELEMENTS if f"{e.lower()}_pct" in a}
    r = engine(
        composition,
        plate_thickness_mm=a["thickness_mm"],
        heat_input_kj_per_mm=a["heat_input_kj_mm"],
        diffusible_hydrogen_ml_per_100g=a["hd_ml_100g"],
        method=a.get("preheat_method", "en1011-2-cet"),
    )
    return {
        "ce_iiw": r.ce_iiw,
        "pcm": r.pcm,
        "cet": r.cet,
        "min_preheat_c": r.min_preheat_c,
        "term_cet_c": r.terms_c["cet"],
        "term_thickness_c": r.terms_c["thickness"],
        "term_hydrogen_c": r.terms_c["hydrogen"],
        "term_heat_input_c": r.terms_c["heat_input"],
        "governing_parameter": r.governing_parameter,
        "in_method_range": r.within_validity,
        "interpass_range": r.interpass_range,
        "notes": list(r.notes),
    }
