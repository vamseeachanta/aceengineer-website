# `pisa_lateral_pile_response`

`pisa_lateral_pile_response` solves a monopile under a horizontal force and a moment at the mudline on the PISA distributed lateral load (p-y) springs. It returns the head displacement, peak bending moment and its depth, iteration count and equilibrium residuals. It ports digitalmodel `geotechnical.lateral_pile_cases.run_lateral_pile_case` with `soil.pisa_components = "distributed_load"`.

The free-head, free-toe Euler beam uses the same central differences on 121 equally spaced nodes as `lateral_pile_response`. Secant stiffness iteration uses relaxation 0.5. The displacement increment must be at most 1e-8 m. The nodal residual and absolute force imbalance must each be at most 1e-5 kN. The absolute moment imbalance must be at most 1e-5 kN × L (kN m), where L is the embedded length in metres.

Each spring is the PISA four-parameter conic in normalised form, interpolated from the origin and 1,024 fractions `(i/1024)^4` of its ultimate displacement. The closely spaced points near zero resolve the initial stiffness. Cowden and Bothkennar clay normalise by su D and su D/G0. The General Dunkirk Sand Model normalises by σ'v D and σ'v D/G0, with σ'v integrated layer by layer.

For shear H applied at height e above the mudline, enter `head_moment_kn_m` as **M = -H e**. Positive M opposes positive shear. For example, 2,000 kN at 30 m requires −60,000 kN m. A head moment that opposes the shear (H and M of the same sign) is refused: the displacements from H and M cancel, and the mesh check cannot establish the accuracy of their difference. On a 6 m pile embedded 32 m (EI 1,000,000,000 kN m²) in Cowden clay with su 80 kPa to 11.95 m and 120 kPa below, G0 50,000 kPa, 10,000 kN with +126,400 kN m gave −0.019573 mm on 121 nodes: H alone gives +20.91 mm and M alone −15.18 mm. Halving the spacing changed it by 0.30%, yet it is 4.69% below an independent continuous solution of −0.020537 mm. The peak is the largest absolute moment across the head (−M), interior nodes (EI times curvature) and free toe (zero).

Supply finite JSON numbers for all dimensions, loads and soil properties. The embedded length must be 1–120 m, the diameter 0.1–15 m and EI 100–1e10 kN m². The maximum absolute head shear is 100,000 kN and the maximum absolute head moment is 1,000,000 kN m. Omitting `head_moment_kn_m` sets the moment to zero.

Select `pisa_cowden_clay_py`, `pisa_bothkennar_clay_py` or `pisa_dunkirk_sand_py` for `soil_method`. List 1–20 contiguous layers from the mudline down to at least the toe. Each layer needs `top_m` and `bottom_m` between 0 and 200 m, positive thickness and positive `g0_kpa` up to 1,000,000 kPa. Clay requires positive `su_kpa` up to 1,000 kPa. Sand requires positive `gamma_kn_m3` up to 15 kN/m³ and `relative_density` from 0 to 1. No layer property has a default.

The tool refuses a profile if any layer along the embedded pile has no spring node. A node exactly on an interface belongs to the upper layer. The zero sand spring at the mudline does not count. On a 32 m pile, a layer from 0.30 m to 0.50 m would fall between the nodes at 0.267 m and 0.533 m. Such a profile needs a finer mesh in a separate analysis.

A layer can contain several nodes and still receive the wrong thickness. On the same pile, nine springs cover 9 × 32/120 = 2.40 m, while a layer from 0.30 m to 2.90 m is 2.60 m thick.

Every case is also solved on a mesh check grid of 241 nodes, half the node spacing. On that grid each spring interval runs between neighbouring midpoints, ending at the mudline or toe for an end node, and where a soil interface crosses an interval, each soil's resistance is weighted by its share of the interval. Because the finer grid meets a round-off floor above 1e-5 kN, the check solve stops at a force tolerance of 1e-6 times |H| + |M|/L, and at least 1e-5 kN. Head displacement and peak moment must each lie within 1% of the check values, and the peak depth within one node spacing (L/120). Both solves must converge. The tool returns the 121-node digitalmodel result only when these checks pass. Otherwise it refuses the profile as not established. Use a finer mesh that resolves the interfaces in a separate analysis.

For example, a 7 m pile embedded 40 m (EI 2,000,000,000 kN m², 100 kN shear) in Cowden clay with su 300 kPa and G0 300,000 kPa to 0.5 m over su 10 kPa and G0 3,000 kPa gives a peak moment of 82.312 kN m on 121 nodes and 83.763 kN m on the check grid, 1.73% apart, so it is refused. An independent continuous solution gives 83.767 kN m. For the worked example below the check grid gives 1.182090 mm and 9,171.237 kN m, within 0.015% and 0.018%.

The 1% limit is a screening assumption. It bounds the change from one halving of the node spacing, not the error, and does not prove convergence. For Dunkirk sand the error falls more slowly than the square of the spacing: in sampled uniform sand profiles the 121-node error was up to 1.6 times the change, so an accepted sand result can be about 1.6% from a converged solution. For example, D 5 m, L 20 m, EI 10,000,000 kN m², 100 kN shear, γ' 10 kN/m³, relative density 0.9 and G0 60,000 kPa is accepted with a displacement change of 0.89%, and its 121-node displacement of 0.254119 mm is about 1.4% above the converged value, 0.2505 to 0.2506 mm. In 16 sampled uniform Cowden and Bothkennar clay profiles the change was at most 0.21% and the error at most 0.27%. Every parity case passes; the largest change is 0.21%, for one-layer Dunkirk sand.

Only the distributed lateral load springs are applied. The PISA distributed moment, base shear and base moment springs are not, so the result does not reproduce a PISA monopile analysis and understates the support of a short, rigid pile. Where a calibration leaves the range in which its conic is defined (for Cowden clay, k falls to p_u/v_u near z/D = 6.4), the tool refuses the case as not established and does not substitute another curve. Digitalmodel checked Cowden against Byrne et al. (2020), Table 4, and Dunkirk against Burd et al. (2020), Table 6, first-hand. Bothkennar is cited through OpenPile 1.0.3. The tool warns when Dunkirk L/D falls outside 2 to 6 or any layer has relative density outside 45% to 90%. Check the load height separately against the calibrated range of 5 to 15 diameters. Static loading only, single pile, no safety factor or allowable displacement. This tool is separate from `lateral_pile_response` because its fields do not fit that tool's tools/list budget (issue #538).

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

The head moves 1.182 mm and the peak moment is 9,170 kN m at 9.87 m after 44 iterations. The JSON gives the digitalmodel reference values. The absolute moment imbalance is about 3.052e-5 kN m, below the limit of 1e-5 kN × 32 m = 3.2e-4 kN m. The tool matches displacement, peak moment and depth to 1e-9 relative. Direct evaluation of the conic on the same beam gives 1.182228 mm and 9,169.605 kN m.

## Continual improvement

For layered sites, compare head displacement and peak moment across successively finer meshes that resolve the soil interfaces. One halving of the node spacing does not establish mesh convergence.
