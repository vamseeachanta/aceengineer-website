"""Parity adapter for the `wellbore_hydraulics` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def wellbore_hydraulics(a):
    from digitalmodel.well.drilling.hydraulics import WellboreHydraulics

    h = WellboreHydraulics(
        pipe_od=a["pipe_od_in"],
        # digitalmodel requires a bore below the OD; it does not enter any of the results compared here
        pipe_id=a["pipe_od_in"] / 2,
        hole_diameter=a["hole_in"],
        mud_weight=a["mud_ppg"],
        flow_rate=a["flow_gpm"],
        tvd=a["tvd_ft"],
        plastic_viscosity=a["pv_cp"],
        yield_point=a["yp_lbf_100ft2"],
        measured_depth=a["measured_depth_ft"],
    )
    loss = h.pressure_drop_annulus()
    return {
        "annular_velocity_ft_min": h.annular_velocity(),
        "annular_loss_psi": loss,
        "ecd_ppg": h.ecd(loss),
        "cuttings_transport_ratio": h.cuttings_transport_ratio(),
    }
