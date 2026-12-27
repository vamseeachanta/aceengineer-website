# `pipe_wall_thickness`

Units: the outside diameter is read in mm. Pipe sizes from NPS 1/2 (21.3 mm) are ordinary. A whole even number from 22 to 60 gives a unit warning, because it is a pipe size in inches. The numbers are still calculated as entered.

`pipe_wall_thickness` compares the required wall of one straight pipe under internal pressure across ASME B31.1, B31.3, B31.4 and B31.8. Supply `design_pressure_mpa`, `outside_diameter_mm`, `corrosion_allowance_mm`, `mill_undertolerance_fraction` and one block per code: `b31_1` and `b31_3` take the tabulated allowable stress at temperature, E, W and y (with `smts_mpa`); `b31_4` and `b31_8` take the design factor F, joint factor E and, for B31.8, temperature derating T (with `smys_mpa`). Each code returns the pressure design thickness, the nominal wall to order and its stress basis. No edition of B31.1, B31.4 or B31.8 was checked.

Pressure in ksi: between 2 MPa (Class 150) and 4 MPa the reply asks whether `design_pressure_mpa` is in ksi and gives the governing wall for both readings. From 0.1 to 2 MPa it states both readings in `assumptions`. Below 0.1 MPa it warns about the pressure unit.

Prompt:

> Compare the required wall thickness of a seamless carbon steel pipe with an outside diameter of 323.9 mm, SMYS of 241 MPa and SMTS of 414 MPa at a design pressure of 10 MPa, with a 3 mm corrosion allowance and a mill undertolerance fraction of 0.125, under the four ASME pressure piping codes the tool covers. Use allowable stresses of 118 MPa for the power piping code and 138 MPa for the process piping code, both with y = 0.4, a design factor of 0.72 for the liquid and gas pipeline codes, and all joint, weld and temperature factors equal to 1. Which code governs, and why do the results differ?

Arguments:

```json
{
  "design_pressure_mpa": 10,
  "outside_diameter_mm": 323.9,
  "corrosion_allowance_mm": 3,
  "mill_undertolerance_fraction": 0.125,
  "smys_mpa": 241,
  "smts_mpa": 414,
  "b31_1": {"allowable_stress_mpa": 118, "joint_efficiency": 1, "weld_strength_factor": 1, "y": 0.4},
  "b31_3": {"allowable_stress_mpa": 138, "quality_factor": 1, "weld_strength_factor": 1, "y": 0.4},
  "b31_4": {"design_factor": 0.72, "joint_factor": 1},
  "b31_8": {"design_factor": 0.72, "joint_factor": 1, "temperature_derating_factor": 1}
}
```

Result:

```json
{
  "governing_code": "ASME B31.1",
  "governing_nominal_thickness_mm": 18.599531615925056,
  "thinnest_nominal_thickness_mm": 12.333218072844625,
  "codes": [{"code": "ASME B31.1", "pressure_design_thickness_mm": 13.274590163934423, "minimum_thickness_mm": 16.274590163934423, "nominal_thickness_mm": 18.599531615925056, "mill_undertolerance_applied": true, "stress_basis_mpa": 118, "stress_basis": "S E W: tabulated allowable stress at design temperature", "factors": {"allowable_stress_mpa": 118, "joint_efficiency": 1, "weld_strength_factor": 1, "y": 0.4}}, {"code": "ASME B31.3", "pressure_design_thickness_mm": 11.404929577464786, "minimum_thickness_mm": 14.404929577464788, "nominal_thickness_mm": 16.462776659959758, "mill_undertolerance_applied": true, "stress_basis_mpa": 138, "stress_basis": "S E W: tabulated allowable stress at design temperature", "factors": {"allowable_stress_mpa": 138, "quality_factor": 1, "weld_strength_factor": 1, "y": 0.4}}, {"code": "ASME B31.4", "pressure_design_thickness_mm": 9.333218072844627, "minimum_thickness_mm": 12.333218072844625, "nominal_thickness_mm": 12.333218072844625, "mill_undertolerance_applied": false, "stress_basis_mpa": 173.52, "stress_basis": "F E SMYS: design factor times joint factor times SMYS", "factors": {"smys_mpa": 241, "design_factor": 0.72, "joint_factor": 1}}, {"code": "ASME B31.8", "pressure_design_thickness_mm": 9.333218072844627, "minimum_thickness_mm": 12.333218072844625, "nominal_thickness_mm": 12.333218072844625, "mill_undertolerance_applied": false, "stress_basis_mpa": 173.52, "stress_basis": "SMYS F E T: SMYS times design, joint and temperature derating factors", "factors": {"smys_mpa": 241, "design_factor": 0.72, "joint_factor": 1, "temperature_derating_factor": 1}}],
  "why_they_differ": ["Allowable stress: B31.1 and B31.3 use a tabulated allowable stress S at design temperature (tensile basis SMTS/3.5 and SMTS/3 respectively); B31.4 and B31.8 use SMYS times a design factor F.", "B31.8 F depends on location class. Select B31.4 F for the installation. Offshore pipelines and risers can have different factors.", "Temperature: B31.1 and B31.3 derate through S at temperature; B31.8 applies the factor T; B31.4 has no derating factor in this equation.", "Mill tolerance: B31.1 and B31.3 add the negative wall tolerance to the ordered wall; B31.4 and B31.8 as implemented use nominal wall.", "Joint efficiency: each code has its own weld joint factor for the same pipe, and B31.1 and B31.3 add a weld strength reduction factor W; B31.1 and B31.3 also add the term P y to the denominator."]
}
```

Warning: The B31.1 and B31.3 allowable stresses are inputs. Check them against the code stress table for the material, design temperature and edition in use.

Warning: B31.4 and B31.8 nominal walls do not include mill undertolerance. Confirm the ordered wall against the pipe specification.
