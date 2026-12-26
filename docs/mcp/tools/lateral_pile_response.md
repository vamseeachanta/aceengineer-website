# `lateral_pile_response`

`lateral_pile_response` solves a single pile under a horizontal force and a moment at the mudline on nonlinear lateral (p-y) springs. The pile is a free-head, free-toe Euler beam on 121 equally spaced nodes, solved by central differences with secant stiffness iteration (relaxation 0.5) until the displacement increment is at most 1e-8 m and the nodal, force and moment residuals are at most 1e-5 kN. The springs follow Matlock (1970) static soft clay or the API sand formulation, layer by layer, with the vertical effective stress integrated through the layers. The tool returns the head displacement, the peak bending moment and its depth, the iterations used and the equilibrium residuals. It is a port of digitalmodel `geotechnical.lateral_pile_cases.run_lateral_pile_case`.

Inputs (m, kN, kPa): `embedded_length_m`, `diameter_m`, `ei_kn_m2`, `head_shear_kn`, `head_moment_kn_m` (omit: 0), `soil_method` and `layers`. Layers are listed from the mudline down, each starting where the one above ends, and cover the embedded length. Each layer gives `top_m`, `bottom_m` and the effective unit weight `gamma_kn_m3`; soft clay adds `su_kpa`, `eps50` and `j`; sand adds `c1`, `c2`, `c3` and `k_kn_m3`. None has a default. A positive head moment turns the pile so that the displacement increases with depth at the head; it acts against a positive head shear.

Limits: static loading only (no cyclic degradation); single pile, so group effects, scour, cyclic accumulation and axial-lateral coupling are not evaluated. No safety factor or allowable displacement is applied. A node on a layer interface takes the deeper layer for soft clay and the upper layer for sand, as digitalmodel. The peak moment is taken over the nodes below the head, as digitalmodel, which sets the head-node moment to zero; the bending moment at the mudline equals the applied head moment, so when that moment is larger than the reported peak the tool says so in a warning and gives the head moment as the peak. This version carries neither the PISA monopile springs nor the displacement and moment profiles; they are listed on issue #538.

Prompt:

> A 1 m diameter pile with a bending stiffness of 2,000,000 kN m² is embedded 30 m in soft clay with an undrained shear strength of 20 kPa, an effective unit weight of 6 kN per cubic metre, a strain at half the peak stress of 0.02 and J of 0.5. Using Matlock soft-clay p-y curves, what are the head displacement and the peak bending moment under a horizontal load of 100 kN at the mudline?

Arguments:

```json
{
  "embedded_length_m": 30,
  "diameter_m": 1,
  "ei_kn_m2": 2000000,
  "head_shear_kn": 100,
  "soil_method": "matlock_1970_soft_clay",
  "layers": [
    {
      "top_m": 0,
      "bottom_m": 30,
      "su_kpa": 20,
      "gamma_kn_m3": 6,
      "eps50": 0.02,
      "j": 0.5
    }
  ]
}
```

Result:

```json
{
  "head_displacement_m": 0.005521512137519688,
  "max_moment_kn_m": 276.28039289663565,
  "max_moment_depth_m": 5.25,
  "iterations": 78,
  "residual_kn": 9.032474062031781e-07,
  "force_balance_kn": -9.864868758313605e-06,
  "moment_balance_kn_m": -7.778747419091153e-05
}
```

The head moves 5.522 mm and the peak moment is 276.280 kN m at 5.25 m, after 78 iterations. The horizontal reactions balance the 100 kN head load to 9.9e-06 kN. digitalmodel returns the same values (parity suite, 1e-9 relative).
