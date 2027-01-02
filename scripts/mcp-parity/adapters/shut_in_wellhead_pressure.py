"""Parity adapter for the `shut_in_wellhead_pressure` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def shut_in_wellhead_pressure(a):
    from digitalmodel.well.gas_column import pressure_profile, pseudo_criticals

    pc = pseudo_criticals(a["composition"])
    kwargs = {}
    if "step_ft" in a:
        kwargs["step_ft"] = a["step_ft"]
    profile = pressure_profile(a["p_bh_psia"], a["t_bh_f"], a["t_s_f"], a["tvd_ft"], a["composition"], **kwargs)
    bottom, top = profile[0], profile[-1]
    return {
        "wellhead_pressure_psia": top.pressure_psia,
        "tpc_corrected_r": pc.tpc_r,
        "ppc_corrected_psia": pc.ppc_psia,
        "epsilon_r": pc.epsilon_r,
        "mw": pc.mw,
        "gamma_g": pc.gamma_g,
        "z_bottom": bottom.z,
        "gradient_bottom_psi_ft": bottom.gradient_psi_ft,
        "z_top": top.z,
        "gradient_top_psi_ft": top.gradient_psi_ft,
        "column_steps": len(profile) - 1,
    }
