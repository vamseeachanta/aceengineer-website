# `berthing_energy`

`berthing_energy` returns E = 0.5 M v² Cm Ce Cs in kJ (PIANC WG33, 2002) and its ratio to the rated energy of one fender. Supply `displacement_t`, `approach_speed_m_s` and `fender_rated_energy_kj`. Optional `mass_coefficient`, `eccentricity_coefficient` and `softness_coefficient` default to 1.5, 0.7 and 1.0, and the result warns when a default is used. No abnormal-impact factor is applied.

Prompt:

> A vessel of 50,000 t displacement berths at 0.15 m/s normal to the quay. Use the default mass, eccentricity and softness coefficients. What is the berthing energy, and is a fender rated at 700 kJ adequate?

Arguments:

```json
{
  "displacement_t": 50000,
  "approach_speed_m_s": 0.15,
  "fender_rated_energy_kj": 700
}
```

Result:

```json
{
  "berthing_energy_kj": 590.625,
  "fender_rated_energy_kj": 700,
  "utilisation": 0.84375,
  "adequate": true,
  "mass_coefficient": 1.5,
  "eccentricity_coefficient": 0.7,
  "softness_coefficient": 1
}
```

Warning: Default values were used for mass_coefficient, eccentricity_coefficient, softness_coefficient. Supply case-specific coefficients where they are known.
