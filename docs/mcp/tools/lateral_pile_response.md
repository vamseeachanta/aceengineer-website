# `lateral_pile_response`

`lateral_pile_response` solves a single pile under a horizontal force and a moment at the mudline on nonlinear lateral (p-y) springs. The pile is a free-head, free-toe Euler beam on 121 equally spaced nodes, solved by central differences with secant stiffness iteration (relaxation 0.5) until the displacement increment is at most 1e-8 m and equilibrium is reached. The nodal and total force tolerance is 1e-5 kN for sand. For clay it is `max(1e-5, 1e-7 × |H|, 1e-7 × |M| / L)` kN, where H is the head shear in kN, M the head moment in kN m and L the embedded length in m. The moment tolerance equals the force tolerance times the embedded length (0.0003 kN m in the worked example). The springs follow Matlock (1970) static soft clay or the API sand formulation, layer by layer, with the vertical effective stress integrated through the layers. The tool returns the head displacement, the peak bending moment and its depth, the iterations used and the equilibrium residuals. It is a port of digitalmodel `geotechnical.lateral_pile_cases.run_lateral_pile_case`.

Inputs (m, kN, kPa): `embedded_length_m`, `diameter_m`, `ei_kn_m2`, `head_shear_kn`, `head_moment_kn_m` (omit: 0), `soil_method` and `layers`. Layers are listed from the mudline down, each starting where the one above ends, and cover the embedded length. Each layer gives `top_m`, `bottom_m` and the effective unit weight `gamma_kn_m3`; soft clay adds `su_kpa`, `eps50` and `j`; sand adds `c1`, `c2`, `c3` and `k_kn_m3`. None has a default. A positive head moment turns the pile so that the displacement increases with depth at the head; it acts against a positive head shear.

Limits: static loading only (no cyclic degradation); single pile, so group effects, scour, cyclic accumulation and axial-lateral coupling are not evaluated. No safety factor or allowable displacement is applied. A node on a layer interface takes the deeper layer for soft clay and the upper layer for sand, as digitalmodel. A layer that starts at or below the toe gives no springs, so the toe node takes the last embedded layer. The tool warns when a layer’s embedded thickness is less than the node spacing (embedded length divided by 120). The nodes can miss or overrepresent such a layer even when finer meshes agree. It extends the clay displacement grid by 120 geometric steps below 1e-5 m to resolve the steep initial resistance.

The reported peak is the largest absolute moment at the 121 nodes, including the head. The applied head moment magnitude is a lower bound on the physical peak. A larger moment can occur between the head and the first interior node.

The tool compares the reported head displacement and peak moment with a 241-node calculation. Both meshes can assign a whole spring to the deeper clay at a layer boundary. If the first check passes, the pile crosses a clay interface and each embedded layer spans at least one spacing, the tool repeats the 121-node calculation with the spring resistance weighted by the length of each clay in the node’s interval. At a boundary exactly on a node, each clay supplies half the resistance it would supply alone.

If those checks pass, the tool compares the original 121-node response directly with a 481-node calculation. A peak between nodes can move less than 1% at each refinement while the total change exceeds 1%. For example, extending the worked example’s pile and clay layer to 70 m and reducing the shear to 1 kN gives peaks of 0.636728, 0.642979 and 0.647294 kN m on 121, 241 and 481 nodes. The reported peak is 0.972% below the first check and 1.632% below the second.

The tool keeps the 121-node result. It stops and warns if a check calculation fails or if either result differs by more than 1% of the absolute check value.

Even when these calculations agree, the nodes can miss a narrow peak. For an interior peak the tool uses the signed moments at the peak and its two neighbours on the original mesh. Assuming a locally quadratic profile, a peak halfway between nodes could rise by `|M[i-1] − 2 M[i] + M[i+1]| / 8` above the nearest sample. The second difference estimates the curvature times the spacing squared. Halving the spacing and applying the quadratic factor gives `(1/2)² / 2 = 1/8`. The tool warns if this estimate exceeds 1% of the reported peak.

This estimate can flag a sharp peak even when it lies on a node. The checks cannot establish convergence. Verify flagged responses on finer meshes before use.

This version carries neither the PISA monopile springs nor the displacement and moment profiles; they are listed on issue #538.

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
  "head_displacement_m": 0.005521677451326007,
  "max_moment_kn_m": 276.26657759433766,
  "max_moment_depth_m": 5.25,
  "iterations": 94,
  "residual_kn": 4.478220071206518e-06,
  "force_balance_kn": 9.707479264875474e-06,
  "moment_balance_kn_m": 0.00011334755187338706
}
```

The head moves 5.522 mm and the peak moment is 276.267 kN m at 5.25 m, after 94 iterations. The horizontal reactions balance the 100 kN head load to 9.7e-06 kN. The result block gives the digitalmodel reference values. The parity suite checks displacement, peak and depth to 1e-9 relative or 1e-12 absolute, requires the same iteration count and uses absolute tolerances scaled to the loads for the residuals.

## Continual improvement

Track how the peak changes with mesh spacing for lightly loaded piles and layered soils.
