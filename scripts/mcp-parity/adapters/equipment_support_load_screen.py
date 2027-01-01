"""Parity adapter for the `equipment_support_load_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def equipment_support_load_screen(a):
    from pathlib import Path

    import digitalmodel
    from digitalmodel.structural.equipment_support import equipment_support_load_screen as engine

    # The W-shape catalogue the digitalmodel tests read; the tool holds the same rows.
    catalog = Path(digitalmodel.__file__).resolve().parents[2] / "data" / "aisc_shapes.yaml"
    args = dict(a)
    args["footprint_m"] = (args.pop("footprint_length_m"), args.pop("beam_spacing_m"))
    r = engine(catalog_path=catalog, **args)
    # Rename the legacy seismic labels until digitalmodel#8134 lands. The equations and loads are unchanged.
    for row in r["combinations"]:
        row["combination"] = (row["combination"].replace("12.4.2.3 (5)", "2.4.5 (8)")
                              .replace("12.4.2.3 (8)", "2.4.5 (10)"))
    # The engine's nested result, flattened to the tool's keys; text notes and the edition basis are not compared.
    gov, seis, wind, beam = r["governing"], r["seismic"], r["wind"], r["beam"]
    return {
        "governing_combination": gov["combination"],
        "governing_beam_load_kn": gov["beam_load_kn"],
        "governing_beam_moment_knm": gov["beam_moment_knm"],
        "governing_max_reaction_kn": gov["max_reaction_kn"],
        "governing_min_reaction_kn": gov["min_reaction_kn"],
        "uplift": r["uplift"],
        "combinations": r["combinations"],
        "seismic_fp_kn": None if seis is None else seis["fp_kn"],
        "seismic_fp_governing": None if seis is None else seis["governing"],
        "seismic_fv_kn": None if seis is None else seis["fv_kn"],
        "wind_qz_kpa": None if wind is None else wind["qz_kpa"],
        "wind_force_kn": None if wind is None else wind["force_kn"],
        "required_zx_in3": beam["required_zx_in3"],
        "fy_ksi": beam["fy_ksi"],
        "omega_b": beam["omega_b"],
        "flange_limit": beam["flange_limit"],
        "web_limit": beam["web_limit"],
        "shortlist": beam["shortlist"],
        "noncompact_excluded": [e["designation"] for e in beam["noncompact_excluded"]],
        "not_established": r["not_established"],
    }
