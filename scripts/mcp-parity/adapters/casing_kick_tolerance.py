"""Parity adapter for the `casing_kick_tolerance` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def casing_kick_tolerance(a):
    from digitalmodel.well.drilling.casing_seats import CasingSection, kick_tolerance

    # The section as select_casing_seats builds it: MW = pore + trip margin, required FG = MW + kick margin.
    mud = a["pore_emw_at_bottom_ppg"] + a["trip_margin_ppg"]
    section = CasingSection(
        shoe_ft=a["shoe_depth_ft"],
        bottom_ft=a["section_bottom_depth_ft"],
        mud_weight_ppg=mud,
        required_fracture_ppg=mud + a["kick_margin_ppg"],
        fracture_at_shoe_ppg=a["fracture_emw_at_shoe_ppg"],
        criterion="fracture_gradient",
    )
    basis = "MCP parity case"  # digitalmodel requires a text for each; it does not enter the arithmetic
    r = kick_tolerance(
        section,
        influx_density_ppg=a["influx_density_ppg"],
        hole_diameter_in=a["hole_diameter_in"],
        pipe_diameter_in=a["pipe_diameter_in"],
        design_kick_intensity_ppg=a["kick_intensity_ppg"],
        minimum_volume_bbl=a["minimum_volume_bbl"],
        influx_density_basis=basis,
        kick_intensity_basis=basis,
        minimum_volume_basis=basis,
    )
    return {
        "shoe_margin_psi": r.shoe_margin_psi,
        "zero_volume_kick_intensity_ppg": r.zero_volume_kick_intensity_ppg,
        "annular_capacity_bbl_ft": r.annular_capacity_bbl_ft,
        "influx_height_ft": r.influx_height_ft,
        "kick_tolerance_bbl": r.volume_bbl,
        "no_tolerance": r.status == "no tolerance",
        "volume_pass_fail": "PASS" if r.passes else "FAIL",
    }
