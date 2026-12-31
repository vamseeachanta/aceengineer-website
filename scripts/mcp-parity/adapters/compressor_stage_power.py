"""Parity adapter for the `compressor_stage_power` MCP tool: tool arguments -> digitalmodel -> Node result keys.

Exclude heat_btu_day from parity. The engine uses half the temperature rise and the
tool withholds the result at every base. The tool tests check the null and warning.
"""

from __future__ import annotations


def compressor_stage_power(a):
    """Accept the tool's bounded finite real inputs, including NumPy scalars, with p2 > p1."""
    from digitalmodel.common.validate import in_range
    from digitalmodel.production_engineering.gas_compressor import (
        centrifugal_stage_power,
        reciprocating_stage_power,
    )
    from digitalmodel.production_engineering.gas_pvt import pseudo_critical_linear

    p1 = in_range("suction_p_psia", a["suction_p_psia"], 0, 10000, low_inclusive=False)
    kw = dict(
        q_mmscfd=in_range("rate_mmscfd", a["rate_mmscfd"], 0, 2000, low_inclusive=False),
        T1_F=in_range("suction_t_f", a["suction_t_f"], -100, 500),
        p1_psia=p1,
        p2_psia=in_range("discharge_p_psia", a["discharge_p_psia"], p1, 20000, low_inclusive=False),
        sg=in_range("gas_sg", a["gas_sg"], 0, 2, low_inclusive=False),
        k=in_range("k_ratio", a["k_ratio"], 1, 2, low_inclusive=False),
        Tb_F=in_range("base_t_f", a.get("base_t_f", 60), -100, 500),
        pb_psia=in_range("base_p_psia", a.get("base_p_psia", 14.7), 0, 20, low_inclusive=False),
    )
    efficiency = in_range(
        "reciprocating_efficiency", a["reciprocating_efficiency"], 0, 1, low_inclusive=False
    )
    cen = centrifugal_stage_power(**kw)
    rec = reciprocating_stage_power(**kw, eff_overall=efficiency)
    tpc, ppc = pseudo_critical_linear(kw["sg"])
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
    }
