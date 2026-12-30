"""Parity adapter for the `compressor_stage_power` MCP tool: tool arguments -> digitalmodel -> Node result keys.

The tool reports `rec_heat_btu_d` only at a base of 14.7 psia and 60 degF, where the engine's fixed
2640 lbmol/d per MMscf/d holds; at any other base the tool returns null, and so does this adapter.
"""

from __future__ import annotations


def compressor_stage_power(a):
    from digitalmodel.production_engineering.gas_compressor import (
        centrifugal_stage_power,
        reciprocating_stage_power,
    )
    from digitalmodel.production_engineering.gas_pvt import pseudo_critical_linear

    kw = dict(
        q_mmscfd=a["rate_mmscfd"],
        T1_F=a["suction_t_f"],
        p1_psia=a["suction_p_psia"],
        p2_psia=a["discharge_p_psia"],
        sg=a["gas_sg"],
        k=a["k_ratio"],
    )
    if "base_t_f" in a:
        kw["Tb_F"] = a["base_t_f"]
    if "base_p_psia" in a:
        kw["pb_psia"] = a["base_p_psia"]
    heat_base = a.get("base_t_f", 60) == 60 and a.get("base_p_psia", 14.7) == 14.7
    cen = centrifugal_stage_power(**kw)
    rec = reciprocating_stage_power(**kw, eff_overall=a["reciprocating_efficiency"])
    tpc, ppc = pseudo_critical_linear(a["gas_sg"])
    return {
        "tpc_linear_r": tpc,
        "ppc_linear_psia": ppc,
        "z1": cen.z1,
        "cen_inlet_acfm": cen.q1_inlet_cfm,
        "cen_ep_first": cen.Ep_first,
        "cen_t2_first_f": cen.T2_first_F,
        "cen_z2": cen.z2,
        "cen_inlet_corrected_acfm": cen.q_corrected_cfm,
        "cen_ep": cen.Ep,
        "cen_exponent": cen.n_ratio,
        "cen_t2_f": cen.T2_F,
        "cen_gas_hp": cen.gas_hp,
        "cen_brake_hp": cen.brake_hp,
        "cen_poly_head_ft_lbf_lbm": cen.poly_head_lbfft_lbm,
        "rec_hp_per_mmscfd": rec.hp_per_MMscfd,
        "rec_brake_hp": rec.brake_hp,
        "rec_t2_f": rec.T2_F,
        "rec_t_avg_f": rec.T_avg_F,
        "rec_cp_btu_lbmol_f": rec.cp_btu_lbmol_F,
        "rec_heat_btu_d": rec.heat_btu_day if heat_base else None,
    }
