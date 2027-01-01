"""Parity adapter for the `gas_well_flowing_bhp` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> digitalmodel keyword.
NAMES = {
    "gas_sg": "sg",
    "tubing_id_in": "d",
    "rel_roughness": "e_d",
    "md_ft": "L",
    "inclination_deg": "theta",
    "whp_psia": "p_hf",
    "wht_f": "T_hf",
    "bht_f": "T_wf",
    "rate_mmscfd": "q",
}


def gas_well_flowing_bhp(a):
    from digitalmodel.production_engineering.gas_well_bhp import gas_bhp_average_tz, gas_bhp_cullender_smith

    kw = {NAMES[k]: v for k, v in a.items()}
    atz = gas_bhp_average_tz(**kw)
    cs = gas_bhp_cullender_smith(**kw)
    return {
        "pwf_atz_psia": atz.p_wf_psia,
        "pwf_cs_psia": cs.p_wf_psia,
        "pmf_cs_psia": cs.p_mf_psia,
        "ppc_psia": atz.Ppc_psia,
        "tpc_r": atz.Tpc_R,
        "f_moody": atz.f_moody,
        "t_avg_r": atz.T_avg_R,
        "z_avg": atz.z_avg,
        "s": atz.s,
        "i_hf": cs.I_hf,
        "i_mf": cs.I_mf,
        "i_wf": cs.I_wf,
        "z_wf": cs.z_wf,
    }
