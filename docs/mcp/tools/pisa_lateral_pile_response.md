# `pisa_lateral_pile_response`

`pisa_lateral_pile_response` solves a monopile under a horizontal force and a moment at the mudline on the PISA distributed lateral load (p-y) springs. The pile is a free-head, free-toe Euler beam on 121 equally spaced nodes, solved by central differences with secant stiffness iteration (relaxation 0.5) until the displacement increment is at most 1e-8 m and the nodal, force and moment residuals are at most 1e-5 kN. That solver is the one `lateral_pile_response` uses. Each spring is the PISA four-parameter conic in normalised form, sampled at 16 fractions of its ultimate displacement. Cowden and Bothkennar clay normalise by su D and su D/G0; the General Dunkirk Sand Model normalises by σ'v D and σ'v D/G0, with σ'v integrated layer by layer. The tool returns the head displacement, the peak bending moment and its depth, the iterations used and the equilibrium residuals. It is a port of digitalmodel `geotechnical.lateral_pile_cases.run_lateral_pile_case` with `soil.pisa_components = "distributed_load"`.

Inputs (m, kN, kPa): `embedded_length_m`, `diameter_m`, `ei_kn_m2`, `head_shear_kn`, `head_moment_kn_m` (omit: 0), `soil_method` (`pisa_cowden_clay_py`, `pisa_bothkennar_clay_py` or `pisa_dunkirk_sand_py`) and `layers`. Layers are listed from the mudline down, each starting where the one above ends, and cover the embedded length. Each layer gives `top_m`, `bottom_m` and `g0_kpa`. Clay adds `su_kpa`; sand adds `gamma_kn_m3` and `relative_density` (a fraction from 0 to 1). None has a default.

Limits: only the distributed lateral load springs are applied. The PISA distributed moment, base shear and base moment springs are not, so the result does not reproduce a PISA monopile analysis and understates the support of a short, rigid pile. Where a calibration leaves the range in which its conic is defined (for Cowden clay, k falls to p_u/v_u near z/D = 6.4), the tool refuses the case as not established and does not substitute another curve. The calibrations are those recorded in digitalmodel `pisa_py`, read there through OpenPile 1.0.3; the papers were not read, and no published field test or 3D finite element benchmark is compared. Static loading only, single pile, no safety factor or allowable displacement. This tool is separate from `lateral_pile_response` because its fields do not fit that tool's tools/list budget (issue #538).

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
  "head_displacement_m": 0.0014387250594852866,
  "max_moment_kn_m": 9784.940364601583,
  "max_moment_depth_m": 10.666666666666666,
  "iterations": 44,
  "residual_kn": 4.594489411147151e-7,
  "force_balance_kn": -0.00000811288987279113,
  "moment_balance_kn_m": -0.000047597283922229394
}
```

The head moves 1.439 mm and the peak moment is 9784.940 kN m at 10.67 m, after 44 iterations. digitalmodel returns the same values (parity suite, 1e-9 relative).
