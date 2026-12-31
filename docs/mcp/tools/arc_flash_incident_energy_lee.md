# `arc_flash_incident_energy_lee`

`arc_flash_incident_energy_lee` gives the arc-flash incident energy at a working distance and the arc-flash boundary by the Ralph Lee theoretical method: E = 2.142e6 V I_bf t / D^2 [J/cm2], with V the system line-to-line voltage [kV], I_bf the three-phase bolted fault current [kA], t the arcing (clearing) time [s] and D the distance from the arc [mm]; in cal/cm2 the constant is 5.12e5 (R. H. Lee, IEEE Trans. Industry Applications IA-18(3), 1982; C. Inshaw and R. A. Wilson, "Arc Flash Hazard Analysis and Mitigation", 2004, eqs (9) and (11)). The distance D_B = sqrt(2.142e6 V I_bf t / E_B) is where the incident energy equals the boundary energy E_B, 1.2 cal/cm2 unless given; only at 1.2 cal/cm2 is it the NFPA 70E arc flash boundary, and at any other E_B the tool says so in a warning. It is a port of digitalmodel `power.protection.arc_flash.arc_flash_incident_energy_lee`, part of digitalmodel issue 8056; the digitalmodel field `within_ieee_1584_voltage_range` is returned as `in_ieee_1584_voltage_range`. Not established: the IEEE 1584-2018 empirical model, whose voltage range is 0.208 kV to 15 kV (its coefficients are not held; inside that voltage range the Lee value is returned with a warning, and the model's bolted fault current, electrode gap and working distance ranges are not checked, so whether the model applies is not decided; below 0.208 kV the warning says the accuracy of the Lee value is not established; that the Lee value is higher than the empirical model is assumed, not shown by a cited comparison), the arcing-current reduction, the enclosure correction, and the PPE category (NFPA 70E assigns categories by its table method, so `ppe_category` is null). This is a screening value, not an arc-flash study. The inputs below are the hand-worked case of the digitalmodel tests.

Prompt:

> A 34.5 kV bus has 20 kA of bolted fault current and the protection clears in 0.1 s. What is the incident energy at 914.4 mm, and where is the arc-flash boundary?

Arguments:

```json
{
  "system_voltage_kv": 34.5,
  "bolted_fault_current_ka": 20,
  "clearing_time_s": 0.1,
  "working_distance_mm": 914.4
}
```

Result:

```json
{
  "incident_energy_j_per_cm2": 176.76493686320705,
  "incident_energy_cal_per_cm2": 42.24783385831908,
  "arc_flash_boundary_mm": 5425.60056504308,
  "boundary_energy_j_per_cm2": 5.0208,
  "in_ieee_1584_voltage_range": false,
  "ppe_category": null
}
```

Warning: PPE category not established: NFPA 70E assigns categories by its table method, not by incident energy

Warning: screening value from the caller's data; the arcing time is the caller's clearing time and no arcing-current reduction is applied; this is not an arc-flash study.

V I_bf t = 34.5 x 20 x 0.1 = 69 and 2.142e6 x 69 = 147,798,000. With D = 914.4 mm, D^2 = 836,127.36 mm^2, so E = 147,798,000 / 836,127.36 = 176.765 J/cm2, or 42.248 cal/cm2. The cal/cm2 form of Inshaw and Wilson, 5.12e5 x 69 / 836,127.36 = 42.25 cal/cm2, agrees within 0.1 %. At 1.2 cal/cm2 (5.0208 J/cm2) the boundary is sqrt(147,798,000 / 5.0208) = 5425.6 mm. At 34.5 kV the voltage is above the IEEE 1584-2018 range, so no fallback warning is given.
