# `pipeline_wall_check`

One call runs four tools in order on the same pipe and counts as four calls. The editions come from the individual tools. The workflow treats the following clause attributions and factors as **assumed**.

| Step | Basis |
| --- | --- |
| `pipe_pressure_containment_dnv` | DNV-OS-F101 (October 2013), Section 5 burst factors |
| `pipe_collapse` | API RP 1111 (2009), equations (9) and (10), including the collapse factors |
| `propagating_buckle` | API RP 1111 (2009), clause 4.3.2.3, equation (18) and the 0.80 arrestor factor |
| `submerged_pipe_weight` | DNV-RP-F109 (October 2010, amended November 2011), clauses 1.5 and 2.3 for weight |

Supply all twelve fields in the example below. Use finite JSON numbers in the stated units. The steel outside diameter is 0.01 to 5 m and must exceed twice the wall of 0.001 to 0.25 m. Both strengths are 1 to 2000 MPa with SMTS at least SMYS. Choose `low`, `normal` or `high` and `seamless`, `ERW` or `DSAW`. Design pressure is 0 to 200 MPa and water depth is 0 to 4000 m. Coating thickness is 0 to 0.5 m. Densities are 0 to 10000 kg/m³. Steel density must be positive, as must coating density when a coating is present. Use minimum contents density and give zero only for an empty pipe.

- `steps` in the envelope holds each tool's own envelope, unchanged: the same result, warnings, references, edition basis and `input_hash` as a separate call with the same inputs.
- `result.checks` gives the utilisation, criterion, verdict and `required_wall_thickness_m` for each check. Bisection finds the least passing wall with utilisation at most 1, holding the other inputs fixed. The pipe must sink. At or above the arrestor limit, assess buckle arrestors or a thicker wall.
- `result.governing_check` is the check that needs the thickest wall. For Grade A DSAW with SMYS 206.8 MPa, the thick-wall crossover occurs at D/t ≈ 7.2517, where 0.6 p_c and 0.80 p_p both equal 34.182 MPa. Buckle governs at 3399 m and collapse at 3400 m in the Grade A example. D/t = 4.5 is the supplied geometry, where the respective limits are 55.137 and 107.434 MPa.
- A failed check makes `overall` FAIL. Otherwise a withheld pass makes it CHECK_UNITS. This includes a sinking verdict when the weight inputs need unit confirmation. The wall calculation uses the inputs as entered.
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
      "criterion": "design pressure ≤ MAOP (DNV-OS-F101, October 2013, Section 5 factors assumed). Utilisation = design_pressure_to_maop",
      "utilisation": 0.3549728876113595,
      "pass_fail": "PASS",
      "required_wall_thickness_m": 0.004625149670158687,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "collapse",
      "tool": "pipe_collapse",
      "criterion": "water pressure ≤ f_o p_c (API RP 1111, 2009, equations (9) and (10) assumed, no ovality). Utilisation = water pressure / allowable",
      "utilisation": 0.9962450040897549,
      "pass_fail": "PASS",
      "required_wall_thickness_m": 0.012678729645654927,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "propagating_buckle",
      "tool": "propagating_buckle",
      "criterion": "water pressure < 0.80 p_p (API RP 1111, 2009, 4.3.2.3, equation (18) and factor assumed). At or above this limit, assess buckle arrestors or a thicker wall. Utilisation = external_to_arrestor_limit_ratio",
      "utilisation": 4.163381850835386,
      "pass_fail": "FAIL",
      "required_wall_thickness_m": 0.0230094545211111,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    },
    {
      "check": "specific_gravity",
      "tool": "submerged_pipe_weight",
      "criterion": "specific gravity > 1, so the pipe sinks with minimum contents. Utilisation = 1 / specific gravity. Weight basis assumed from DNV-RP-F109 clauses 1.5 and 2.3. On-bottom stability is not assessed",
      "utilisation": 0.5607784077365694,
      "pass_fail": "PASS",
      "specific_gravity": 1.7832355636448805,
      "required_wall_thickness_m": 0.002659432889415947,
      "required_wall_basis": "passing wall by bisection to double precision, other inputs held"
    }
  ]
}
```

Warning: propagating_buckle: The external pressure exceeds the propagating buckle pressure: a buckle, once started, will run along the pipe at this depth. Buckle arrestors or a thicker wall are the usual answers.

## Continual improvement

Replay the printed wall through the workflow when checking a new example. At the 1500 m minimum above, buckle clears its strict limit and burst requests pressure confirmation because the thicker wall uses only 18.94% of MAOP.
