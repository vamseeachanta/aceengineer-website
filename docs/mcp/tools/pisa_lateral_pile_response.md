# `pisa_lateral_pile_response`

`pisa_lateral_pile_response` solves a monopile under a horizontal force and a moment at the mudline on the PISA distributed lateral load (p-y) springs. The pile is a free-head, free-toe Euler beam on 121 equally spaced nodes, solved by central differences with secant stiffness iteration (relaxation 0.5) until the displacement increment is at most 1e-8 m and the nodal, force and moment residuals are at most 1e-5 kN. That solver is the one `lateral_pile_response` uses. Each spring is the PISA four-parameter conic in normalised form, interpolated from the origin and 1,024 fractions `(i/1024)^4` of its ultimate displacement. The closely spaced points near zero resolve the initial stiffness. Cowden and Bothkennar clay normalise by su D and su D/G0; the General Dunkirk Sand Model normalises by σ'v D and σ'v D/G0, with σ'v integrated layer by layer. The tool returns the head displacement, the peak bending moment and its depth, the iterations used and the equilibrium residuals. It is a port of digitalmodel `geotechnical.lateral_pile_cases.run_lateral_pile_case` with `soil.pisa_components = "distributed_load"`.

For shear H applied at height e above the mudline, enter `head_moment_kn_m` as **M = -H e**. Positive M opposes positive shear. For example, 2,000 kN at 30 m requires −60,000 kN m. The peak is the largest absolute moment across the head (−M), interior nodes (EI times curvature) and free toe (zero).

Inputs (m, kN, kPa): `embedded_length_m`, `diameter_m`, `ei_kn_m2`, `head_shear_kn`, `head_moment_kn_m` (omit: 0), `soil_method` (`pisa_cowden_clay_py`, `pisa_bothkennar_clay_py` or `pisa_dunkirk_sand_py`) and `layers`. Layers are listed from the mudline down, each starting where the one above ends, and cover the embedded length. Each layer gives `top_m`, `bottom_m` and `g0_kpa`. Clay adds `su_kpa`; sand adds `gamma_kn_m3` and `relative_density` (a fraction from 0 to 1). None has a default.

Limits: only the distributed lateral load springs are applied. The PISA distributed moment, base shear and base moment springs are not, so the result does not reproduce a PISA monopile analysis and understates the support of a short, rigid pile. Where a calibration leaves the range in which its conic is defined (for Cowden clay, k falls to p_u/v_u near z/D = 6.4), the tool refuses the case as not established and does not substitute another curve. Digitalmodel checked Cowden against Byrne et al. (2020), Table 4, and Dunkirk against Burd et al. (2020), Table 6, first-hand. Bothkennar is cited through OpenPile 1.0.3. The tool warns when Dunkirk L/D falls outside 2 to 6 or any layer has relative density outside 45% to 90%. Check the load height separately against the calibrated range of 5 to 15 diameters. Static loading only, single pile, no safety factor or allowable displacement. This tool is separate from `lateral_pile_response` because its fields do not fit that tool's tools/list budget (issue #538).

Prompt:

> An 8 m monopile with a bending stiffness of 3,000,000,000 kN m² is embedded 32 m in clay: undrained shear strength 80 kPa to 12 m and 120 kPa below, small-strain shear modulus 50,000 kPa throughout. On the Cowden PISA p-y springs alone, what are the head displacement and the peak bending moment under 2,000 kN horizontal load at the mudline?

Arguments:

```json
{
  "embedded_length_m": 32,
  "diameter_m": 8,
  "ei_kn_m2": 3000000000,
  "head_shear_kn": 2000,
  "soil_method": "pisa_cowden_clay_py",
  "layers": [
    {
      "top_m": 0,
      "bottom_m": 12,
      "su_kpa": 80,
      "g0_kpa": 50000
    },
    {
      "top_m": 12,
      "bottom_m": 32,
      "su_kpa": 120,
      "g0_kpa": 50000
    }
  ]
}
```

Result:

```json
{
  "head_displacement_m": 0.0011822624473468556,
  "max_moment_kn_m": 9169.643753692402,
  "max_moment_depth_m": 9.866666666666667,
  "iterations": 44,
  "residual_kn": 4.4522906961219633e-7,
  "force_balance_kn": -0.0000063674231114418944,
  "moment_balance_kn_m": -0.000030516284538428806
}
```

The head moves 1.182 mm and the peak moment is 9,170 kN m at 9.87 m after 44 iterations. The JSON gives the digitalmodel reference values. The tool matches displacement, peak moment and depth to 1e-9 relative. Direct evaluation of the conic on the same beam gives 1.182228 mm and 9,169.605 kN m.
