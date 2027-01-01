# `pipe_embedment`

`pipe_embedment` returns the as-laid embedment of a pipeline on clay or sand: the penetration z at which the vertical penetration resistance Qv(z) equals the pipe's submerged weight. The resistance forms are those of DNV-RP-F114 as implemented by digitalmodel (`geotechnical.pipe_embedment`); the edition and clause are not established, so the tool gives no pass or fail.

Supply `diameter_m`, `submerged_weight_kn_per_m`, `gamma_submerged_kn_per_m3` and `drainage`:

- `undrained` needs `su_mudline_kpa` and `su_gradient_kpa_per_m`; the strength is taken at the pipe invert. The form is limited to z <= D/2.
- `drained` needs `friction_angle_deg` (Vesic Nγ). The form is limited to z <= D.

A weight that needs a deeper embedment is refused as not established. Give `bending_stiffness_knm2` and `lay_tension_kn` together to add the touchdown lay factor k_lay = 0.6 + 0.4 (EI k / T0²)^0.25 with k = Qv/z; the tension must exceed (3 √EI W)^(2/3) and k_lay must be at least 1 at the static embedment. Deeper, where k = Qv/z is usually lower, the search takes k_lay as at least 1; at the as-laid root Qv is above W, so this floor never sets the result. Dynamic lay effects are excluded.

Prompt:

> A 0.5 m pipeline weighing 2 kN/m submerged is laid with 200 kN tension (EI 30,000 kN·m²) on soft clay with 1 kPa at the mudline rising 1.5 kPa/m (6 kN/m³). What are the static and as-laid embedments?

Arguments:

```json
{
  "diameter_m": 0.5,
  "submerged_weight_kn_per_m": 2,
  "gamma_submerged_kn_per_m3": 6,
  "drainage": "undrained",
  "su_mudline_kpa": 1,
  "su_gradient_kpa_per_m": 1.5,
  "bending_stiffness_knm2": 30000,
  "lay_tension_kn": 200
}
```

Result:

```json
{
  "static_embedment_m": 0.05673272689978148,
  "static_z_over_d": 0.11346545379956297,
  "static_resistance_kn_per_m": 2.0000000000005014,
  "as_laid_embedment_m": 0.12239491216271647,
  "as_laid_z_over_d": 0.24478982432543295,
  "as_laid_resistance_kn_per_m": 2.8329557192731074,
  "lay_factor": 1.4164778596365537,
  "minimum_lay_tension_kn": 102.5985568006018
}
```
