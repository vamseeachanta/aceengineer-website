"""Parity adapter for the `surface_pressure_masp` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import dataclasses


def surface_pressure_masp(a):
    from digitalmodel.well.drilling.masp import masp_screen

    r = masp_screen(
        WD=a["water_depth_ft"],
        TD=a["total_depth_ft"],
        D_shoe=a["shoe_depth_ft"],
        MW=a["mud_ppg"],
        FG=a["shoe_fracture_ppg"],
        h_i=a["influx_height_ft"],
        D_h=a["hole_in"],
        D_p=a["pipe_od_in"],
        rho_i=a["influx_ppg"],
        rho_sw=a["seawater_ppg"],
        dMW_ob=a["overbalance_ppg"],
        dFG=a["fg_offset_ppg"],
        f_hc=a["hc_fraction"],
        P_app=a["applied_psi"],
        air_gap_ft=a["air_gap_ft"],
    )
    # The basis is text, not compared; every other field is the Node result key.
    return {k: v for k, v in dataclasses.asdict(r).items() if k != "basis"}
