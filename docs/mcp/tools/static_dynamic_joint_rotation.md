# `static_dynamic_joint_rotation`

`static_dynamic_joint_rotation` corrects the pseudo-static and dynamic rotation of a riser flexible joint whose stiffness falls with rotation. The rotations come from a global analysis run with a constant joint stiffness k_0. The riser stiffness K of the stress joint plus pipe is taken from a 10 deg pre-run of the `stress_joint_profile` shooting solve. By default that pre-run uses k_0; `k_pre_knm_deg` replaces k_0 there. The pseudo-static stiffness is the last table value k_s = k(theta_n), and theta_s' = theta_s (1 + k_0/K)/(1 + k_s/K). theta_d' solves theta_d' = theta_d (1 + k_0/K)/(1 + k(theta_d')/K) as a fixed point to 1e-9 deg, with k linear in the supplier table. The tool refuses any dynamic rotation outside the table, including intermediate interpolation steps. It does not check the pseudo-static or combined joint rotation against the table. The tool returns M_fj = k_s theta_s' + k(theta_d') theta_d', the secant stiffness k_sec = M_fj/theta_fj and the total rotation theta_fj + M_fj/K. It then runs the profile at (theta, k_sec). It is a port of digitalmodel `riser.flex_joint_profile.static_dynamic_joint_rotation`, part of digitalmodel issue 7829, and reproduces that issue's non-linear golden cases 4 and 5 to 1e-6. Those cases need the pre-run joint stiffnesses 24 and 77 kNm/deg (digitalmodel #7929, found by inverting the pre-run). The workbook input that holds them is not established. With the default k_0 pre-run, K differs from the golden K by about 6e-5 relative. The series-spring correction is attributed by the source workbook to a design manual that is not public. Stress-joint stresses and fatigue are not handled here. The inputs below are golden case 4 of the issue.

Prompt:

> A global riser analysis with a constant 40 kNm/deg flexible joint gave 5 deg pseudo-static and 3 deg dynamic joint rotation. The steel riser is 0.254 m outer diameter with a 0.02 m wall, E = 207 GPa, at 1,500 kN effective tension, through a stress joint 3 m long with a 0.035 m wall over its top 0.3 m and a linear taper below it (parabolic coefficient 0). The joint's supplier secant stiffness table is given, and K comes from a 10 deg pre-run at 24 kNm/deg. What are the corrected rotations and the joint moment?

Arguments:

```json
{
  "od_m": 0.254,
  "wt_m": 0.02,
  "wt_top_m": 0.035,
  "l1_m": 0.3,
  "l_m": 3,
  "taper_k_per_m": 0,
  "e_gpa": 207,
  "tension_kn": 1500,
  "k_0_knm_deg": 40,
  "theta_s_deg": 5,
  "theta_d_deg": 3,
  "table_deg": [
    0.02,
    0.05,
    0.1,
    0.2,
    0.5,
    1,
    2,
    3,
    4,
    6,
    8,
    10,
    12,
    15
  ],
  "table_knm_deg": [
    81.2252,
    61.7034,
    50.1187,
    40.7091,
    30.9249,
    25.1189,
    20.4029,
    18.0661,
    16.5723,
    14.6742,
    13.4609,
    12.5893,
    11.9192,
    11.1474
  ],
  "k_pre_knm_deg": 24
}
```

Result:

```json
{
  "k_riser_knm_deg": 117.41494553309093,
  "k_s_knm_deg": 11.147399999999998,
  "theta_s_mod_deg": 6.122124829022101,
  "m_s_knm": 68.24577431904096,
  "theta_d_mod_deg": 3.5052149604169616,
  "k_d_knm_deg": 17.31140989212914,
  "m_d_knm": 60.68021293980124,
  "theta_fj_deg": 9.627339789439064,
  "m_fj_knm": 128.9259872588422,
  "k_sec_knm_deg": 13.391652323341761,
  "pipe_rotation_deg": 1.098037278589097,
  "theta_total_deg": 10.72537706802816,
  "profile_k_sj_knm_deg": 117.41809476358739,
  "profile_m_0_knm": 128.9263412688933,
  "profile_theta_fj_deg": 9.627366224567645,
  "profile_m_l_knm": 61.131934536518564,
  "profile_phi_0_deg": 1.0980108434605151
}
```

The corrected rotations are 6.122125 deg pseudo-static and 3.505215 deg dynamic. The joint moment is 128.926 kN·m at a secant stiffness of 13.392 kN·m/deg, and the total top rotation is 10.725 deg.
