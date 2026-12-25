"""Parity adapter for the `stress_joint_profile` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

KNM_DEG = 1000.0 / (math.pi / 180.0)  # N m/rad per kN m/deg


def stress_joint_profile(a):
    from digitalmodel.riser.flex_joint_profile import stress_joint_profile as engine

    r = engine(
        D=a["od_m"], t=a["wt_m"], t_top=a["wt_top_m"], L1=a["l1_m"], L=a["l_m"], k=a["taper_k_per_m"],
        E=a["e_gpa"] * 1e9, T=a["tension_kn"] * 1000.0, k_fj=a["k_fj_knm_deg"] * KNM_DEG,
        theta=math.radians(a["theta_deg"]), steps=a.get("steps_m", (0.025, 0.04, 0.06)),
    )
    return {
        "k_sj_knm_deg": r.stress_joint_stiffness / KNM_DEG,
        "k_inf_knm_deg": r.far_end_stiffness / KNM_DEG,
        "theta_fj_deg": math.degrees(r.joint_rotation),
        "phi_0_deg": math.degrees(r.top_rotation),
        "m_0_knm": r.top_moment / 1000.0,
        "m_l_knm": r.moment_at_taper_end / 1000.0,
        "phi_l_deg": math.degrees(r.rotation_at_taper_end),
        "v_0_kn": r.shear[0] / 1000.0,
        "phi_n_deg": math.degrees(r.phi[-1]),
        "z_n_m": r.z[-1],
        "nodes": len(r.z),
    }
