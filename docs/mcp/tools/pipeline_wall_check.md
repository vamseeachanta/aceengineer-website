# `pipeline_wall_check`

`pipeline_wall_check` is the first Deckhand workflow (issue #583). One call runs four live tools in this order on one input set: `pipe_pressure_containment_dnv` (burst, DNV-ST-F101 Sec. 5), `pipe_collapse` (API RP 1111 Equations (9) and (10)), `propagating_buckle` (API RP 1111 4.3.2.3, arrestor limit 0.80 p_p) and `submerged_pipe_weight` (specific gravity with the minimum contents). It counts as 4 calls for the rate limit.

- `steps` in the envelope holds each tool's own envelope, unchanged: the same result, warnings, references, edition basis and `input_hash` as a separate call with the same inputs.
- `result.checks` gives the utilisation, criterion, verdict and `required_wall_thickness_m` for each check. Bisection finds the least passing wall with utilisation at most 1, holding the other inputs fixed. The pipe must sink. At or above the arrestor limit, assess buckle arrestors or a thicker wall.
- `result.governing_check` is the check that needs the thickest wall. With these closed forms the propagating buckle limit (0.80 p_p) needs more wall than collapse (0.7 or 0.6 p_c) except for thick walls, near D/t 4.5 for Grade A DSAW pipe.
- The collapse step fixes E = 207000 MPa, ν = 0.3 and seawater 1025 kg/m3; the buckle and weight steps use the same seawater density. All steps use the nominal wall: for fabrication tolerance, corrosion allowance or de-rating, call `pipe_pressure_containment_dnv` itself.
- The MCP prompt `pipeline_wall_check_steps` walks through the same four calls one by one.

Prompt:

> A line pipe has an outside diameter of 0.32385 m, a wall of 0.0127 m, SMYS 448.16 MPa and SMTS 530.9 MPa, seamless, normal safety class, at a design pressure of 10 MPa in 1500 m of seawater. The steel density is 7850 kg per cubic metre, with a 0.003 m coating of 900 kg per cubic metre and contents of at least 800 kg per cubic metre. Check burst, collapse, propagating buckle and specific gravity: which check governs, and what wall does it need?

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "smts_mpa": 530.9,
  "safety_class": "normal",
  "manufacturing": "seamless",
  "steel_density_kg_m3": 7850,
  "coating_density_kg_m3": 900,
  "coating_thickness_m": 0.003,
  "contents_density_kg_m3": 800,
  "design_pressure_mpa": 10,
  "water_depth_m": 1500
}
```

Result:

```json
{
  "overall": "FAIL",
  "governing_check": "propagating_buckle",
  "governing_required_wall_thickness_m": 0.0230094545211111,
  "wall_thickness_m": 0.0127,
  "checks": [
    {
      "check": "burst",
      "tool": "pipe_pressure_containment_dnv",
      "criterion": "design pressure ≤ MAOP (DNV-ST-F101 pressure containment); utilisation = design_pressure_to_maop",
      "utilisation": 0.3549728876113595,
      "pass_fail": "PASS",
      "required_wall_thickness_m": 0.004625149670158687,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "collapse",
      "tool": "pipe_collapse",
      "criterion": "water pressure ≤ f_o p_c (API RP 1111 Equation (9), no ovality); utilisation = water pressure / allowable",
      "utilisation": 0.9962450040897549,
      "pass_fail": "PASS",
      "required_wall_thickness_m": 0.012678729645654927,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "propagating_buckle",
      "tool": "propagating_buckle",
      "criterion": "water pressure < 0.80 p_p (API RP 1111 4.3.2.3). At or above this limit, assess buckle arrestors or a thicker wall. Utilisation = external_to_arrestor_limit_ratio",
      "utilisation": 4.163381850835386,
      "pass_fail": "FAIL",
      "required_wall_thickness_m": 0.0230094545211111,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "specific_gravity",
      "tool": "submerged_pipe_weight",
      "criterion": "specific gravity > 1, so the pipe sinks with minimum contents; utilisation = 1 / specific gravity. On-bottom stability is not assessed",
      "utilisation": 0.5607784077365694,
      "pass_fail": "PASS",
      "specific_gravity": 1.7832355636448805,
      "required_wall_thickness_m": 0.002659432889415947,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    }
  ]
}
```
