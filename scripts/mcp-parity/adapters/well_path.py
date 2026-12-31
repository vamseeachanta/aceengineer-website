"""Parity adapter for the `well_path` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def well_path(a):
    from digitalmodel.well.wellpath.workflow import minimum_curvature_survey as engine

    r = engine(
        a["survey"],
        tie_in={
            "tvd": a.get("tie_in_tvd_m", 0.0),
            "north": a.get("tie_in_north_m", 0.0),
            "east": a.get("tie_in_east_m", 0.0),
        },
        vertical_section_azimuth_deg=a.get("vertical_section_azimuth_deg", 0.0),
        dls_course_length=a.get("dls_course_length_m", 30.0),
    )
    # Renames only: the engine's lengths are in the unit given, which the tool labels metres.
    return {
        "stations": [
            {
                "measured_depth_m": s["md"],
                "inclination_deg": s["inc"],
                "azimuth_deg": s["azi"],
                "tvd_m": s["tvd"],
                "north_m": s["north"],
                "east_m": s["east"],
                "vertical_section_m": s["vertical_section"],
                "dls_deg_per_course": s["dls"],
            }
            for s in r["stations"]
        ],
        "max_dls_deg_per_course": r["max_dls"],
        "max_dls_measured_depth_m": r["max_dls_depth"],
        "total_tvd_m": r["total_tvd"],
        "horizontal_displacement_m": r["horizontal_displacement"],
        "dls_course_length_m": r["dls_course_length"],
        "vertical_section_azimuth_deg": r["vertical_section_azimuth_deg"],
    }
