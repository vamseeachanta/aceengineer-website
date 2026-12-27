# `weld_preheat`

`weld_preheat` gives three carbon equivalents of a steel from its composition in weight %: CE(IIW) = C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15, Pcm = C + Si/30 + (Mn + Cu + Cr)/20 + Ni/60 + Mo/15 + V/10 + 5 B (Ito and Bessyo) and CET = C + (Mn + Mo)/10 + (Cr + Cu)/20 + Ni/40. It then gives the minimum preheat by EN 1011-2 Annex C method B (the CET method), Tp = 697 CET + 160 tanh(d/35) + 62 HD^0.35 + (53 CET - 32) Q - 328 in degC, from the plate thickness d (mm), the heat input Q (kJ/mm, arc energy times the thermal efficiency of the process) and the diffusible hydrogen HD of the weld metal (ml/100 g). The eight elements C, Mn, Cr, Mo, V, Ni, Cu and Si are required (give 0 for an absent element); B, Nb and Ti are optional. The method range (CET 0.20 to 0.50 %, d 10 to 90 mm, HD 1 to 20 ml/100 g, Q 0.5 to 4.0 kJ/mm, and composition limits per element, including B up to 0.005 % when B is given) is reported, not enforced; a value at a range end, to 1e-9 relative, is inside the range: outside it the formula is still evaluated and a warning is given. A CE(IIW) above 0.45 is flagged; that is the screening threshold of the tool specification, not a code limit. digitalmodel read the coefficients and ranges from secondary public sources; the equation number in EN 1011-2 is not established, so check them against the edition you hold. The maximum interpass temperature, method A, AWS D1.1 Annex H and the hydrogen scale letters are not established. The inputs below are invented.

Prompt:

> A generic C-Mn steel holds 0.15 % carbon, 1.40 % manganese, 0.05 % chromium, 0.02 % molybdenum, 0.01 % vanadium, 0.10 % nickel, 0.10 % copper and 0.30 % silicon. It is welded in 30 mm plate at a heat input of 1.5 kJ per mm with 5 ml of diffusible hydrogen per hundred grams of weld metal. Give the carbon equivalents and the minimum preheat by the CET method.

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
  "thickness_mm": 30,
  "heat_input_kj_mm": 1.5,
  "hd_ml_100g": 5
}
```

Result:

```json
{
  "ce_iiw": 0.4126666666666666,
  "pcm": 0.2415,
  "cet": 0.302,
  "min_preheat_c": 78.56905755701177,
  "term_cet_c": 210.494,
  "term_thickness_c": 111.16522725035806,
  "term_hydrogen_c": 108.90083030665369,
  "term_heat_input_c": -23.991,
  "governing_parameter": "cet",
  "in_method_range": true,
  "interpass_range": "minimum 79 degC (the preheat); the maximum interpass temperature is not established: it depends on the material and the qualified procedure",
  "notes": [
    "B not given: the 5 B term of Pcm is omitted",
    "B, Nb, Ti not given: not checked against the CET composition range"
  ]
}
```

CET is 0.302 %, CE(IIW) 0.413 % and Pcm 0.242 %. The four terms of the preheat formula are 210.494 degC from CET, 111.165 degC from the thickness, 108.901 degC from the hydrogen and -23.991 degC from the heat input; less 328 degC they give a minimum preheat of 78.569 degC. Every input is inside the method range, so no warning is given. The maximum interpass temperature is not established.
