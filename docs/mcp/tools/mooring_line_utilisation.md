# `mooring_line_utilisation`

`mooring_line_utilisation` checks the tension in each line of a spread mooring at a prescribed offset against its minimum breaking strength (MBS). Each line is one uniform, inextensible grounded catenary from an anchor on the seabed to its fairlead. The fairlead moves by the offset along x, with no sway or yaw, and the horizontal tension is solved so that the grounded length plus the suspended reach equals the anchor-to-fairlead distance. The fairlead tension is multiplied by the dynamic factor and, with one line lost, by n / (n - 1), the simplified redistribution of digitalmodel; the new equilibrium offset is not solved. The safety factor MBS / T is compared with the ABS Guide for Position Mooring Systems (April 2022), Section 3/7.7, Table 3 factor of the condition and analysis method: intact 2.00 quasi-static and 1.67 dynamic, one line lost 1.43 and 1.25 (digitalmodel records that API RP 2SK 3rd edition, Sec. 7.2, Table 5 gives the same rows as tension limits). A dynamic factor of 1.0 selects the quasi-static factor, a larger one the dynamic factor. Lines are numbered from 1 in the order given. DNV-OS-E301 partial factors are not offered. Screening only, not a mooring analysis.

Prompt:

> Four mooring lines of 800 m and 100 kg/m submerged weight hold a vessel in 100 m of water. The fairleads are 40 m from the centre on the x and y axes, ten metres below the surface, and the anchors lie 822.6 m out on the same axes. Each line has a minimum breaking strength of 6,000 kN. The vessel is offset 5 m along x and the dynamic factor is 1.5. Which line governs, and what is its utilisation?

Arguments:

```json
{
  "water_depth_m": 100,
  "lines": [
    {
      "fairlead_m": [
        40,
        0,
        -10
      ],
      "anchor_m": [
        822.6,
        0
      ],
      "length_m": 800,
      "submerged_kg_per_m": 100,
      "mbs_kn": 6000
    },
    {
      "fairlead_m": [
        0,
        40,
        -10
      ],
      "anchor_m": [
        0,
        822.6
      ],
      "length_m": 800,
      "submerged_kg_per_m": 100,
      "mbs_kn": 6000
    },
    {
      "fairlead_m": [
        -40,
        0,
        -10
      ],
      "anchor_m": [
        -822.6,
        0
      ],
      "length_m": 800,
      "submerged_kg_per_m": 100,
      "mbs_kn": 6000
    },
    {
      "fairlead_m": [
        0,
        -40,
        -10
      ],
      "anchor_m": [
        0,
        -822.6
      ],
      "length_m": 800,
      "submerged_kg_per_m": 100,
      "mbs_kn": 6000
    }
  ],
  "offset_m": 5,
  "condition": "intact",
  "dynamic_factor": 1.5
}
```

Result:

```json
{
  "condition": "intact",
  "analysis_method": "dynamic",
  "dynamic_factor": 1.5,
  "load_increase_factor": 1,
  "lines": [
    {
      "line_number": 1,
      "pretension_kn": 586.9059605709929,
      "max_tension_kn": 568.2778369744907,
      "mbs_kn": 6000,
      "safety_factor": 10.558215734655393,
      "required_safety_factor": 1.67,
      "utilisation_of_mbs": 0.09471297282908178,
      "utilisation": 0.15817066462456658,
      "min_mbs_required_kn": 949.0239877473995,
      "passes": true
    },
    {
      "line_number": 2,
      "pretension_kn": 586.9059605709929,
      "max_tension_kn": 881.8059186291412,
      "mbs_kn": 6000,
      "safety_factor": 6.804218335626079,
      "required_safety_factor": 1.67,
      "utilisation_of_mbs": 0.14696765310485685,
      "utilisation": 0.24543598068511097,
      "min_mbs_required_kn": 1472.6158841106658,
      "passes": true
    },
    {
      "line_number": 3,
      "pretension_kn": 586.9059605709929,
      "max_tension_kn": 1643.2081153138886,
      "mbs_kn": 6000,
      "safety_factor": 3.651393846027756,
      "required_safety_factor": 1.67,
      "utilisation_of_mbs": 0.2738680192189814,
      "utilisation": 0.45735959209569893,
      "min_mbs_required_kn": 2744.1575525741937,
      "passes": true
    },
    {
      "line_number": 4,
      "pretension_kn": 586.9059605709929,
      "max_tension_kn": 881.8059186291412,
      "mbs_kn": 6000,
      "safety_factor": 6.804218335626079,
      "required_safety_factor": 1.67,
      "utilisation_of_mbs": 0.14696765310485685,
      "utilisation": 0.24543598068511097,
      "min_mbs_required_kn": 1472.6158841106658,
      "passes": true
    }
  ],
  "governing_line": 3,
  "governing_tension_kn": 1643.2081153138886,
  "governing_allowable_kn": 3592.814371257485,
  "governing_utilisation": 0.45735959209569893,
  "margin": 0.542640407904301,
  "all_pass": true
}
```

The 5 m offset moves every fairlead toward +x, away from the anchor of line 3 at x = -822.6 m. Line 3 carries 1,643.208 kN including the dynamic factor of 1.5, a safety factor of 6,000 / 1,643.208 = 3.651 against the required 1.67 (intact, dynamic). Its utilisation is 1,643.208 x 1.67 / 6,000 = 0.457, and every line passes. At zero offset each line carries 586.906 kN.
