# `pipe_bending_external_pressure`

Units: the bending strain is read in percent. For 0.01 to 0.03 percent, the reply states in `assumptions` when the same number as a fraction would not pass.

`pipe_bending_external_pressure` checks bending strain with net external pressure under API RP 1111 (2009) Section 4.3.2.2, Equation (13). Supply `outside_diameter_m`, `wall_thickness_m`, `smys_mpa`, `external_pressure_mpa`, `internal_pressure_mpa`, `bending_strain_percent`, `ovality_percent`, `manufacturing` (`seamless`, `erw`, `dsaw`) and `load_condition` (`installation` 3.33, `in_place` 2.0). Net internal pressure and D/t above 50 are refused. The collapse factor is the one printed in 2009, which gives a utilisation equal to or above that of the May 2011 errata.

Prompt:

> Check a seamless pipe for buckling under bending with external pressure during installation. It has an outside diameter of 0.219075 m, a wall of 0.022225 m, SMYS of 482.633 MPa and ovality of 0.5 percent. The external pressure is 12.2589 MPa, the internal pressure is 0 MPa and the bending strain is 0.15 percent.

Arguments:

```json
{
  "outside_diameter_m": 0.219075,
  "wall_thickness_m": 0.022225,
  "smys_mpa": 482.633,
  "external_pressure_mpa": 12.2589,
  "internal_pressure_mpa": 0,
  "bending_strain_percent": 0.15,
  "ovality_percent": 0.5,
  "manufacturing": "seamless",
  "load_condition": "installation"
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "utilisation": 0.30917763945121335,
  "bending_ratio": 0.09847285714285714,
  "pressure_ratio": 0.18259772417642775,
  "ovality_reduction_factor": 0.9090909090909091,
  "collapse_pressure_mpa": 95.90872156102738,
  "pure_bending_buckling_strain_percent": 5.072463768115942,
  "bending_safety_factor": 3.33,
  "collapse_factor": 0.7
}
```
