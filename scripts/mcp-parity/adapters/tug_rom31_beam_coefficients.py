"""Parity adapter for the `tug_rom31_beam_coefficients` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> digitalmodel keyword.
NAMES = {
    "wind_area_m2": "wind_lateral_area_m2",
    "loa_m": "ship_length_overall_m",
    "superstructure": "superstructure",
    "loading": "loading",
    "c_ct": "current_transverse_factor",
    "lpp_m": "length_between_perpendiculars_m",
    "beam_m": "beam_m",
    "draft_m": "draft_m",
    "wind_form_factor": "wind_form_factor",
    "friction_coef": "friction_coefficient",
    "cg_fwd_m": "cg_forward_of_midships_m",
}


def tug_rom31_beam_coefficients(a):
    from digitalmodel.tug.rom31_beam_coefficients import beam_coefficients as engine
    from digitalmodel.tug.rom31_beam_coefficients import current_transverse_factor

    a = dict(a)
    depth = a.pop("water_depth_m", None)
    cct = (None if depth is None
           else current_transverse_factor(water_depth_m=depth, draft_m=a["draft_m"]))
    if cct is not None:
        a["c_ct"] = cct["value"]
    r = engine(**{NAMES[k]: v for k, v in a.items()})
    w, c = r["wind"], r["current"]
    return {
        "wind_area_m2": w["lateral_area_m2"],
        "wind_cy": w["lateral_coefficient"],
        "wind_cn": w["yaw_moment_coefficient"],
        "wind_cy_cvf_1_0": w["spread"]["lateral_coefficient"][0],
        "wind_cy_cvf_1_3": w["spread"]["lateral_coefficient"][1],
        "wind_cn_low": w["spread"]["yaw_moment_coefficient"][0],
        "wind_cn_high": w["spread"]["yaw_moment_coefficient"][-1],
        "wind_kev": w["eccentricity_coefficient"],
        "cur_area_m2": c["lateral_area_m2"],
        "cur_cy": c["lateral_coefficient"],
        "cur_cn": c["yaw_moment_coefficient"],
        "cur_cy_new_hull": c["spread"]["lateral_coefficient"][0],
        "cur_cy_in_service": c["spread"]["lateral_coefficient"][-1],
        "cur_friction_part": c["friction_part"],
        "c_ct": a["c_ct"],
        "c_ct_status": "given" if cct is None else cct["status"],
        "c_ct_uncertainty": None if cct is None else cct["uncertainty"],
        "depth_draft_ratio": None if cct is None else cct["depth_draft_ratio"],
        "length_m": r["ship_length_m"],
        # The engine names the missing centre of gravity as a gap when the yaw stays about it.
        "yaw_about": ("centre_of_gravity" if any("cg_forward_of_midships_m" in g for g in r["gaps"])
                      else "midships"),
        "holding_load_factor": r["holding_load_factor"],
        "air_density_kg_m3": r["density_kg_m3"]["air"],
        "water_density_kg_m3": r["density_kg_m3"]["water"],
    }
