# `slay_strain`

`slay_strain` returns S-lay bending strain D/(2R) in the overbend and sagbend from `outside_diameter_m`, `sagbend_radius_m` and `overbend_radius_m`, each utilisation against an assumed 0.5 % allowable strain, and PASS or FAIL. Each radius must be at least 10 D.

Prompt:

> During S-lay of a pipe with a 0.32385 m outside diameter, the sagbend radius is 200 m and the stinger radius is 150 m. What are the overbend and sagbend bending strains, and do they pass the tool's screening limit?

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "sagbend_radius_m": 200,
  "overbend_radius_m": 150
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "sagbend_strain": 0.000809625,
  "overbend_strain": 0.0010795000000000002,
  "allowable_strain": 0.005,
  "sagbend_utilisation": 0.161925,
  "overbend_utilisation": 0.21590000000000004,
  "governing_region": "overbend"
}
```

Warning: The 0.5 % allowable strain is assumed. Confirm the limit for the pipe, coating and lay method.
