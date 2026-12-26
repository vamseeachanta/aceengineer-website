# `stress_joint_profile`

`stress_joint_profile` shares a total top rotation between a riser flexible joint of linear (secant) stiffness and the tapered stress joint and pipe below it. It builds 306 nodes down from the joint centre (80, 121 and 104 steps of h1, h2 and h3, default 0.025, 0.04 and 0.06 m, each ending on the top length l1 and the stress-joint length l), takes the wall from the taper t = k u^2 + (t - t_top - k (L - L1)^2)/(L - L1) u + t_top with a constant bore, sets the far end as a semi-infinite tensioned beam M = sqrt(E I T) phi, marches dM/dz = -T sin(phi) and dphi/dz = -M/(E I) (z measured down from the joint centre, so the moment and rotation are positive and fall with z) up to the top with a predictor-corrector step, and solves the far-end rotation so that phi_0 + M_0/k_fj = theta to 1e-9 deg or 1e-10 of theta, whichever is smaller. Only the physical profile is accepted, with every rotation between 0 and theta and every moment positive; where the secant iteration leaves it, the root is bisected between a far-end rotation of 0 and theta. It returns the stiffness of the stress joint plus riser K_sj = M_0/phi_0, the joint rotation theta_fj = theta - phi_0, the moments and rotations at the joint and at the end of the taper, and the far-end values. It is a port of digitalmodel `riser.flex_joint_profile.stress_joint_profile`, part of digitalmodel issue 7829, and reproduces that issue's linear-joint golden cases to 1e-6. A non-linear joint table, stress-joint stresses and fatigue are not handled here. The method is beam-column theory with no code clause; the edition and section of the textbook reference are not established. A warning is given when the far end z_N is under 2 sqrt(EI/T), where the semi-infinite end condition is poor. The inputs below are golden case 1 of the issue.

Prompt:

> A steel riser of 0.254 m outer diameter and 0.02 m wall, E = 207 GPa, at 1,500 kN effective tension hangs off a flexible joint of 30 kNm/deg through a stress joint 3 m long with a 0.035 m wall over its top 0.3 m and a linear taper below it (parabolic coefficient 0). For a total top rotation of 6 deg, how much does the joint take and what is the moment at the joint?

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
  "k_fj_knm_deg": 30,
  "theta_deg": 6
}
```

Result:

```json
{
  "k_sj_knm_deg": 117.41755830450221,
  "k_inf_knm_deg": 97.91684706713585,
  "theta_fj_deg": 4.778978555402494,
  "phi_0_deg": 1.2210214445975063,
  "m_0_knm": 143.3693566620752,
  "m_l_knm": 67.98058537740492,
  "phi_l_deg": 0.6942841921807277,
  "v_0_kn": 31.963847132327107,
  "phi_n_deg": 0.04689065914786682,
  "z_n_m": 13.080000000000037,
  "nodes": 306,
  "residual_deg": 1.2722218725854067e-14
}
```

Warning: A non-linear joint (secant stiffness against rotation) is not handled here; give the secant stiffness at the design rotation.

The joint takes 4.778979 deg of the 6 deg and the pipe 1.221021 deg. The moment at the joint is 143.369 kN·m and 67.981 kN·m at the end of the taper; the stress joint plus riser stiffness is 117.418 kN·m/deg against 97.917 kN·m/deg for the plain pipe.
