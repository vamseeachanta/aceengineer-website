"""Parity adapter for the `static_dynamic_joint_rotation` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

KNM_DEG = 1000.0 / (math.pi / 180.0)  # N m/rad per kN m/deg


def static_dynamic_joint_rotation(a):
    from digitalmodel.riser.flex_joint_profile import static_dynamic_joint_rotation as engine

    optional = {}
    if "k_pre_knm_deg" in a:
        optional["pre_run_joint_stiffness"] = a["k_pre_knm_deg"] * KNM_DEG
    r = engine(
        D=a["od_m"], t=a["wt_m"], t_top=a["wt_top_m"], L1=a["l1_m"], L=a["l_m"], k=a["taper_k_per_m"],
        E=a["e_gpa"] * 1e9, T=a["tension_kn"] * 1000.0, k_0=a["k_0_knm_deg"] * KNM_DEG,
        theta_s=math.radians(a["theta_s_deg"]), theta_d=math.radians(a["theta_d_deg"]),
        rotations=[math.radians(x) for x in a["table_deg"]],
        stiffnesses=[k * KNM_DEG for k in a["table_knm_deg"]],
        steps=(0.025, 0.04, 0.06), **optional,
    )
    p = r.profile
    return {
        "k_riser_knm_deg": r.riser_stiffness / KNM_DEG,
        "k_s_knm_deg": r.static_stiffness / KNM_DEG,
        "theta_s_mod_deg": math.degrees(r.static_rotation),
        "m_s_knm": r.static_moment / 1000.0,
        "theta_d_mod_deg": math.degrees(r.dynamic_rotation),
        "k_d_knm_deg": r.dynamic_stiffness / KNM_DEG,
        "m_d_knm": r.dynamic_moment / 1000.0,
        "theta_fj_deg": math.degrees(r.joint_rotation),
        "m_fj_knm": r.joint_moment / 1000.0,
        "k_sec_knm_deg": r.secant_stiffness / KNM_DEG,
        "pipe_rotation_deg": math.degrees(r.pipe_rotation),
        "theta_total_deg": math.degrees(r.total_rotation),
        "profile_k_sj_knm_deg": p.stress_joint_stiffness / KNM_DEG,
        "profile_m_0_knm": p.top_moment / 1000.0,
        "profile_theta_fj_deg": math.degrees(p.joint_rotation),
        "profile_m_l_knm": p.moment_at_taper_end / 1000.0,
        "profile_phi_0_deg": math.degrees(p.top_rotation),
    }
