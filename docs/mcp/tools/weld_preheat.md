# `weld_preheat`

`weld_preheat` returns the carbon equivalents of a steel from its composition, CE(IIW), Pcm and CET, and the minimum preheat by the CET method of EN 1011-2 (Annex C, method B): `Tp = 697 CET + 160 tanh(d/35) + 62 HD^0.35 + (53 CET - 32) Q - 328` in degC, with the plate thickness `d` in mm, the diffusible hydrogen `HD` in ml/100 g and the heat input `Q` in kJ/mm. It reports the four terms of the formula, the governing term (the largest of the CET, thickness and hydrogen terms) and whether every input lies inside the method range. Outside the range the formula is still evaluated and a warning names the input. A CE(IIW) above 0.45 is flagged as the screening threshold of the tool specification, not a code limit. The minimum interpass temperature is the preheat; the maximum interpass temperature is not established (it depends on the material and the qualified procedure) and is returned as null. The coefficients and ranges were read from secondary public sources, not from a held copy of the standard, so the edition is not established: check them against the edition the project holds. The composition below is the generic C-Mn steel of the digitalmodel test and describes no real heat.

Prompt:

> A generic C-Mn steel has 0.15 C, 1.4 Mn, 0.05 Cr, 0.02 Mo, 0.01 V, 0.1 Ni, 0.1 Cu and 0.3 Si by weight percent. The plate is 30 mm thick, the heat input 1.5 kJ per mm and the diffusible hydrogen 5 ml per hundred grams of weld metal. Give the carbon equivalents and the minimum preheat by the CET method.

Arguments:

```json
{
  "c_pct": 0.15,
  "mn_pct": 1.4,
  "cr_pct": 0.05,
  "mo_pct": 0.02,
  "v_pct": 0.01,
  "ni_pct": 0.1,
  "cu_pct": 0.1,
  "si_pct": 0.3,
  "plate_thickness_mm": 30,
  "heat_input_kj_per_mm": 1.5,
  "diffusible_hydrogen_ml_per_100g": 5
}
```

Result:

```json
{
  "ce_iiw": 0.4126666666666666,
  "pcm": 0.2415,
  "cet": 0.302,
  "min_preheat_c": 78.56905755701177,
  "min_interpass_c": 78.56905755701177,
  "max_interpass_c": null,
  "preheat_terms_c": {
    "cet_term_c": 210.494,
    "thickness_term_c": 111.16522725035806,
    "hydrogen_term_c": 108.90083030665369,
    "heat_input_term_c": -23.991
  },
  "governing_parameter": "cet",
  "in_method_range": true,
  "notes": [
    "B not given: the 5 B term of Pcm is omitted",
    "Nb, Ti not given: not checked against the CET composition range"
  ]
}
```

CET is 0.302, so the CET term is 210.494 degC; the thickness term is 111.165 degC, the hydrogen term 108.901 degC and the heat-input term -23.991 degC. Less the constant 328 degC, the minimum preheat is 78.569 degC, and the CET term governs. CE(IIW) is 0.413, below the 0.45 screening flag, and every input is inside the method range, so no warning is given. The notes say that boron was not given (the 5 B term of Pcm is omitted) and that Nb and Ti were not checked against the composition range.
