# `line_pressure_drop`

`line_pressure_drop` returns the Darcy-Weisbach head loss h = (f L / D + ΣK) V² / (2 g), the pressure drop ρ g h, the velocity and the Reynolds number of one line at a steady flow. Below Re = 2300, f = 64/Re (Hagen-Poiseuille) and both Swamee-Jain fields are null. At Re ≥ 2300, the tool checks Colebrook-White against Swamee and Jain (1976). Supply `flow_m3_h`, `inner_diameter_m`, `length_m`, `roughness_m`, `density_kg_m3` and `kinematic_viscosity_m2_s`. Optional `minor_loss_k` (default 0) is the sum of fitting coefficients from the caller's cited table; no K-factor table is held. Optional `elevation_change_m` (default 0) is added to give the total head. Without `velocity_limit_m_s` the velocity check is not established. It is a port of digitalmodel `process_piping.floater_screen.line_pressure_drop`.

Prompt:

> Seawater of density 1025 kg per cubic metre and kinematic viscosity 0.00000105 square metres per second flows at 360 cubic metres per hour through a line of 0.2 m bore, 150 m long, roughness 0.000045 m, fittings K = 4.5, rising 12 m. What are the head loss and pressure drop, and is the velocity within 3.5 m/s?

Arguments:

```json
{
  "flow_m3_h": 360,
  "inner_diameter_m": 0.2,
  "length_m": 150,
  "roughness_m": 0.000045,
  "density_kg_m3": 1025,
  "kinematic_viscosity_m2_s": 1.05e-6,
  "minor_loss_k": 4.5,
  "elevation_change_m": 12,
  "velocity_limit_m_s": 3.5
}
```

Result:

```json
{
  "velocity_m_s": 3.1830988618379066,
  "reynolds": 606304.5451119824,
  "regime": "turbulent",
  "friction_factor": 0.015422333836942758,
  "swamee_jain_friction_factor": 0.01551040608689281,
  "swamee_jain_spread_percent": 0.5710695338411398,
  "friction_head_m": 5.975316949033246,
  "minor_head_m": 2.3246742077596325,
  "head_loss_m": 8.299991156792878,
  "elevation_change_m": 12,
  "total_head_m": 20.299991156792878,
  "pressure_drop_kpa": 83.42998598470695,
  "total_pressure_drop_kpa": 204.05178098470694,
  "velocity_check_status": "within",
  "velocity_limit_m_s": 3.5,
  "velocity_utilisation": 0.9094568176679733
}
```

The velocity of 3.183 m/s is within the 3.5 m/s limit the caller gave (utilisation 0.909). The limit is the caller's service basis, not a value this tool holds.
