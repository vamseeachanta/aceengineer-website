"""Parity adapter for the `wellbore_hydraulics` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def wellbore_hydraulics(a):
    """Require eight finite real scalars. Flow, PV and YP may be zero.

    The engine checks positive diameters, mud weight and depths, OD < hole
    and MD >= TVD. The public schema also bounds each field from above.
    """
    from digitalmodel.common.validate import positive
    from digitalmodel.well.drilling.hydraulics import WellboreHydraulics

    pipe_od = positive("pipe_od_in", a["pipe_od_in"])
    h = WellboreHydraulics(
        pipe_od=pipe_od,
        # digitalmodel requires a bore below the OD; it does not enter any of the results compared here
        pipe_id=pipe_od / 2,
        hole_diameter=a["hole_in"],
        mud_weight=a["mud_ppg"],
        flow_rate=a["flow_gpm"],
        tvd=a["tvd_ft"],
        plastic_viscosity=a["pv_cp"],
        yield_point=a["yp_lbf_100ft2"],
        # The tool requires an explicit depth even though the engine defaults None to TVD.
        measured_depth=positive("measured_depth_ft", a["measured_depth_ft"]),
    )
    loss = h.pressure_drop_annulus()
    return {
        "annular_velocity_ft_min": h.annular_velocity(),
        "annular_loss_psi": loss,
        "ecd_ppg": h.ecd(loss),
        # The engine method caps AV / 120 and has no slip velocity term.
        "capped_cleaning_velocity_ratio": h.cuttings_transport_ratio(),
    }
