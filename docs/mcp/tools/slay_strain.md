# `slay_strain`

Units: the sagbend water depth is read in m. Depths from 1 m are ordinary. For 1 to 4 m, the reply states in `assumptions` when the same number in km would not pass.

`slay_strain` returns S-lay bending strain D/(2R) in the overbend and sagbend from `outside_diameter_m`, `sagbend_radius_m` and `overbend_radius_m`. Each radius must be at least 10 D. These strains are geometry and use no code clause.

To add a verdict, give all eight check inputs: `wall_thickness_m`, `smys_mpa`, `sagbend_water_depth_m`, `overbend_water_depth_m`, `ovality_percent`, `manufacturing`, `strain_amplification_factor` and `bending_safety_factor`. The tool then applies API RP 1111 (2009) Section 4.3.2.2, Equations (13), (14) and (17), to an empty pipe with D/t up to 50 and returns the allowable strain, the utilisation and PASS or FAIL. None of the inputs has a default. Part of the set is refused, and the refusal names what is missing. With the radii alone the result holds the two strains and a warning that no verdict is made.

Prompt:

> A seamless pipe with a 0.508 m outside diameter, a 0.0127 m wall and SMYS of 448.16 MPa is laid by S-lay in 300 m of water. The sagbend radius is 200 m and the stinger radius is 150 m, with the overbend above water (0 m depth). Ovality is 0.5 percent, the strain amplification factor is 1 and the bending safety factor is 2. What are the bending strains, and do they pass the buckling check?

Arguments:

```json
{
  "outside_diameter_m": 0.508,
  "sagbend_radius_m": 200,
  "overbend_radius_m": 150,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "sagbend_water_depth_m": 300,
  "overbend_water_depth_m": 0,
  "ovality_percent": 0.5,
  "manufacturing": "seamless",
  "strain_amplification_factor": 1,
  "bending_safety_factor": 2
}
```

Result:

```json
{
  "sagbend_strain": 0.00127,
  "overbend_strain": 0.0016933333333333334,
  "pass_fail": "PASS",
  "sagbend_allowable_strain": 0.001706801886519544,
  "overbend_allowable_strain": 0.005681818181818181,
  "sagbend_utilisation": 0.9231228679725603,
  "overbend_utilisation": 0.2980266666666667,
  "sagbend_external_pressure_mpa": 3.016575,
  "overbend_external_pressure_mpa": 0.0,
  "governing_region": "sagbend"
}
```

## Changed on 19 December 2026

The tool compared both strains with an assumed limit of 0.5 % and cited Section 6.2.1, which is about platform safety systems. The 2009 edition has no fixed strain limit for installation. The limit and its verdict are removed.

| Case | Before | Now |
|---|---|---|
| Example above, sagbend | Allowable 0.500 %, utilisation 0.25, PASS | Allowable 0.171 %, utilisation 0.92, PASS |
| Same pipe, sagbend radius 100 m (strain 0.254 %) | Utilisation 0.51, PASS | Utilisation 1.15, FAIL |
| 0.32385 m pipe, radii 200 m and 150 m only | Utilisation 0.16 and 0.22, PASS | Strains 0.081 % and 0.108 %, no verdict |

Table: `slay_strain` before and after the correction.

The collapse factor is the value printed in the 2009 edition. With the May 2011 errata the allowable strain of the example is 0.207 %. The tool keeps the lower value, as `pipe_bending_external_pressure` does.
