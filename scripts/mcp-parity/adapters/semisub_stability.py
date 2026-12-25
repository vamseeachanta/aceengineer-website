"""Parity adapter for the `semisub_stability` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def _spaces(items, kind, fraction):
    out = []
    for i, sp in enumerate(items or []):
        x0, x1, y0, y1, z0, z1 = sp["box_m"]
        row = {"name": f"{kind} {i + 1}", "x_m": (x0, x1), "y_m": (y0, y1), "z_m": (z0, z1)}
        if fraction in sp:
            row[fraction] = sp[fraction]
        out.append(row)
    return out


def semisub_stability(a):
    from digitalmodel.naval_architecture.semisub_stability import SemiInput, semisub_stability as run

    lc, bc, sl, st, top = a["columns_m"]
    wp, hp = a["pontoon_m"]
    data = {
        "pontoon": a["pontoon"], "column_length_m": lc, "column_width_m": bc, "column_spacing_long_m": sl,
        "column_spacing_trans_m": st, "column_top_m": top, "pontoon_width_m": wp, "pontoon_height_m": hp,
        "draft_m": a["draft_m"], "weight_t": a["weight_t"], "kg_m": a["kg_m"], "lcg_m": a.get("lcg_m", 0.0),
        "tanks": _spaces(a.get("tanks"), "tank", "usable_fraction"),
        "compartments": _spaces(a.get("compartments"), "compartment", "permeability"),
    }
    r = run(SemiInput.from_dict(data))
    b = r.ballast
    intact = {k: getattr(r, k) for k in (
        "displacement_t", "volume_m3", "waterplane_area_m2", "kb_m", "bm_trans_m", "bm_long_m", "kg_m",
        "free_surface_correction_m", "free_surface_correction_long_m", "gm_trans_m", "gm_long_m")}
    ballast = {k: getattr(b, k) for k in (
        "required_t", "usable_t", "worst_unavailable_tank", "usable_with_one_unavailable_t",
        "margin_with_one_unavailable_t", "fill_fraction", "sufficient_with_one_unavailable")}
    flooded = [{k: getattr(f, k) for k in (
        "equilibrium_heel_deg", "draft_m", "trim_by_stern_m", "gm_damaged_m", "flooded_volume_m3",
        "small_angle_heel_deg", "small_angle_differs_more_than_5pct", "swept_to_deg")} for f in r.flooded]
    return {"intact": intact, "ballast": ballast, "flooded": flooded}
