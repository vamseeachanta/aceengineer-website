# `jtube_pull_in`

`jtube_pull_in` screens the pull-in of a cable, umbilical or pipe through a J-tube: the pull force at the top of the tube at one position of the pull, and the bending stress of the product in the bends. It is a quasi-static closed form for a string that slides with Coulomb friction.

| Input | Unit | Meaning |
|---|---|---|
| `path` | m, degrees | The tube from the bellmouth to the top: `straight` with `length_m` and `inclination_deg`, or `bend` with `radius_m`, `start_inclination_deg` and `end_inclination_deg`. Inclinations are above horizontal in the direction of pull. Pieces must meet without a kink |
| `line` | m, kN/m, kN m² | What lies in the tube, from the bellmouth up: `name`, `length_m`, `submerged_weight_kn_m`, and for the product `outer_diameter_m`, `inner_diameter_m` and `bending_stiffness_kn_m2`. It must fill the path |
| `friction_coefficient`, `friction_basis` | - | Sliding friction between line and tube |
| `back_tension_kn`, `back_tension_basis` | kN | Effective tension at the bellmouth |
| `radial_clearance_m`, `radial_clearance_basis` | m | Tube inner radius minus product outer radius |
| `allowable_bending_stress_mpa`, `allowable_basis` | MPa | Optional, given together. Without them there is no verdict |

Friction, back tension, clearance and allowable have no default, and each needs a few words on where it comes from.

The contact force per length is q = |ε T / R - w cos φ| and the tension grows by dT/ds = w sin φ + μ q. Each bend is solved in closed form, also where the line moves from one wall to the other. The top tension is returned with its four parts: back tension, submerged weight, friction on straights and friction in bends. The bending stress is EI (D/2) / (I (R - c)) for the whole bend if any section touches the inner wall or has zero contact force throughout. Only a bend with outer contact alone in every section uses R + c.

`bending_pass_fail` is PASS when the peak bending stress is at most the allowable. It is absent, with a NOT EVALUATED warning, when no allowable is given or no product lies in a bend.

## Not covered

- The extra force and contact where a stiff product is bent at the ends of a bend. For a stiff pipe the real pull force is higher than the result.
- Ovalisation, axial and hoop stress, and contact concentrations at the pull head, bellmouth and clamps.
- Inertia, drag, vessel motion and stick-slip.
- Deflection of the tube, out-of-plane bends and torsion.
- The line outside the tube: the back tension is an input.
- The strength of winch, wire, pull head, tube and supports. There is no verdict on the pull force.
- Other positions of the pull. Run each one, because the largest force can come before the end.

No standard is cited, so the reply carries no `edition_basis`. The comparison of the method with a finite-element pull-in model has not been made.

A path with a kink, a line shorter than the path, a clearance not below the bend radius and a line that would need compression are refused.

Prompt:

> A J-tube runs 10 m at 30 degrees from the bellmouth, then bends on a 5 m radius from 30 to 90 degrees and rises 20 m. The product is 40 m long, weighs 1 kN/m in water, is 0.3 m outside and 0.25 m inside, and has an EI of 500 kN m². The friction coefficient is 0.25, the back tension 20 kN, the radial clearance 0.1 m and the allowable bending stress 100 MPa, all made-up example values. What is the pull force at the top, and does the product pass the bending check?

Arguments:

```json
{
  "path": [
    {"kind": "straight", "length_m": 10, "inclination_deg": 30},
    {"kind": "bend", "radius_m": 5, "start_inclination_deg": 30, "end_inclination_deg": 90},
    {"kind": "straight", "length_m": 20, "inclination_deg": 90}
  ],
  "line": [
    {"name": "product", "length_m": 40, "submerged_weight_kn_m": 1, "outer_diameter_m": 0.3, "inner_diameter_m": 0.25, "bending_stiffness_kn_m2": 500}
  ],
  "friction_coefficient": 0.25,
  "friction_basis": "made-up example value",
  "back_tension_kn": 20,
  "back_tension_basis": "made-up example value",
  "radial_clearance_m": 0.1,
  "radial_clearance_basis": "made-up example value",
  "allowable_bending_stress_mpa": 100,
  "allowable_basis": "made-up example value"
}
```

Result:

```json
{
  "top_tension_kn": 59.43435221940171,
  "components_kn": {"back_tension": 20.0, "submerged_weight": 29.33012701892219, "straight_friction": 2.1650635094610973, "bend_friction": 7.9391616910184215},
  "path_length_m": 35.23598775598299,
  "rise_m": 29.33012701892219,
  "max_bend_contact_kn_m": 7.886870443880342,
  "peak_bending_stress_mpa": 74.35201575143748,
  "segments": [
    {"kind": "straight", "max_contact_kn_m": 0.8660254037844387, "segment": 0, "line_section": "product", "length_m": 10.0, "rise_m": 4.999999999999999, "start_tension_kn": 20.0, "end_tension_kn": 27.165063509461095, "weight_kn": 4.999999999999999, "friction_kn": 2.165063509461097},
    {"kind": "bend", "radius_m": 5, "max_contact_kn_m": 7.886870443880342, "intrados_contact": true, "extrados_contact": false, "product_radius_m": 4.9, "curvature_1_m": 0.2040816326530612, "bending_moment_knm": 102.0408163265306, "bending_stress_mpa": 74.35201575143748, "segment": 1, "line_section": "product", "length_m": 5.23598775598299, "rise_m": 4.330127018922193, "start_tension_kn": 27.165063509461095, "end_tension_kn": 39.43435221940171, "weight_kn": 4.330127018922193, "friction_kn": 7.9391616910184215, "contact_switch_inclinations_deg": []},
    {"kind": "straight", "max_contact_kn_m": 6.123233995736766e-17, "segment": 2, "line_section": "product", "length_m": 20.0, "rise_m": 20.0, "start_tension_kn": 39.43435221940171, "end_tension_kn": 59.43435221940171, "weight_kn": 20.0, "friction_kn": 3.061616997868383e-16}
  ],
  "bending_utilisation": 0.7435201575143747,
  "bending_pass_fail": "PASS"
}
```
