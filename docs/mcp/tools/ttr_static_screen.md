# `ttr_static_screen`

`ttr_static_screen` screens one top-tensioned production riser (TTR) on a TLP or spar under a static host offset and a uniform current load. It returns the submerged weight per metre by Archimedes' principle (steel and contents in air less the seawater displaced by the outer diameter), the top and base effective tension, the tension factor TF = T_top / (w_s L) and its ratio to the minimum you give, and the geometric stroke X^2 / (hypot(L, X) + L) and its ratio to the stroke capacity you give. The lateral response is a tensioned beam with the effective tension varying linearly from the base to the top, solved by central finite differences at two spacings with Richardson extrapolation: end angles, shear at the wellhead, peak bending moment and its elevation. The wellhead end is pinned, or a rotational spring of the stiffness you give for a stress joint, which also returns the base moment. Give exactly one of `top_tension_n` or `tf` (tension factor). Inner strings add weight only. The minimum tension factor and the stroke capacity are your inputs; the tool holds no value from API STD 2RD, which digitalmodel names as the method basis. The result lists what is not established: elastic and dynamic stroke, pressure and von Mises stresses, keel-joint contact, VIV and fatigue. The inputs below are invented.

Prompt:

> An invented top-tensioned production riser is 1,500 m long: a steel outer casing of 0.27305 m outer diameter and 0.020244 m wall, with one tubing string of 0.1143 m outer diameter and 0.00688 m wall inside. Steel is 7,850 kg per cubic metre with a Young's modulus of 207 GPa, the contents are oil at 800 kg per cubic metre and seawater is 1,025 kg per cubic metre. The host is 30 m off station and the current load is 50 N per metre. The tension factor is 1.4 against a minimum of 1.3, and the stroke capacity is 7.5 m. Give the tensions, the stroke and the end angles.

Arguments:

```json
{
  "length_m": 1500,
  "od_m": 0.27305,
  "wt_m": 0.020244,
  "inner": [
    {
      "od_m": 0.1143,
      "wt_m": 0.00688
    }
  ],
  "steel_kg_m3": 7850,
  "fluid_kg_m3": 800,
  "sea_kg_m3": 1025,
  "offset_m": 30,
  "current_n_m": 50,
  "tf_min": 1.3,
  "stroke_cap_m": 7.5,
  "e_gpa": 207,
  "tf": 1.4
}
```

Result:

```json
{
  "submerged_weight_n_per_m": 1142.9038505882531,
  "total_submerged_weight_n": 1714355.7758823796,
  "top_tension_n": 2400098.0862353314,
  "base_tension_n": 685742.3103529518,
  "tension_factor": 1.4,
  "tf_min": 1.3,
  "tension_factor_over_minimum": 1.0769230769230769,
  "geometric_stroke_m": 0.29997000599850043,
  "stroke_cap_m": 7.5,
  "geometric_stroke_ratio": 0.039996000799800056,
  "bending_stiffness_nm2": 26758677.967467595,
  "wellhead_end": "pinned",
  "base_k_nm_rad": 0,
  "base_moment_nm": 0,
  "angle_lower_rad": 0.08217591945345047,
  "angle_upper_rad": -0.0073420150492116585,
  "angle_lower_deg": 4.708333362289711,
  "angle_upper_deg": -0.4206664754413635,
  "shear_lower_n": 57239.219589574466,
  "max_bending_moment_nm": 5132.233469828228,
  "peak_location_m": 24.699599465954606,
  "small_angle_exceeded": false,
  "fd_intervals": 2247,
  "not_established": [
    "Elastic stretch change under offset is not established; total stroke demand is not reported.",
    "Clamped stress joint at the wellhead is not established; both ends are pinned.",
    "Pressure end-cap and hoop stress and von Mises utilisation are not established.",
    "Dynamic tensioner response is not established.",
    "Keel-joint contact is not established.",
    "VIV and fatigue are not established."
  ]
}
```

The submerged weight is 1,142.904 N/m, so the 1,500 m riser weighs 1,714,356 N in water. At a tension factor of 1.4 the top tension is 2,400,098 N and the base tension 685,742 N. The geometric stroke at 30 m offset is 0.29997 m, 4.0 % of the 7.5 m capacity. The lower end angle is 4.708 deg and the upper -0.421 deg, both below the 10 deg small-angle limit in magnitude; the peak bending moment is 5,132 N.m at 24.7 m above the wellhead.
