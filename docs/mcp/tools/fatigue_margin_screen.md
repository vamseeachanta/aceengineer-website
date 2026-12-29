# `fatigue_margin_screen`

`fatigue_margin_screen` screens one alternating plus mean stress on an unwelded part by the stress-life method of Shigley's Mechanical Engineering Design, 10th ed., Chapter 6. The corrected endurance limit is the product of the Marin factors (ka surface, kb size, kc load, kd temperature, ke reliability, kf miscellaneous; a missing factor is 1) times the uncorrected rotating-beam limit Se'. Both stresses are multiplied by Kf = 1 + q (Kt - 1). It gives the modified Goodman factor of safety 1 / (sa / Se + sm / Sut), the Gerber factor, the Soderberg factor 1 / (sa / Se + sm / Sy) and the first-cycle yield factor Sy / (sa + |sm|) on the Kf stresses. The lowest fatigue factor governs. The separate elastic yield check uses Sy divided by the absolute peak stress Kt × (nominal amplitude + absolute nominal mean). A nominal tensile peak at or above Sut rules out a fatigue life calculation. For a compressive mean no benefit is taken (n = Se / sa). The S-N line runs from f Sut at 1e3 cycles to Se at 1e6 cycles (Basquin form Sf = a N^b); the life comes from the Goodman equivalent fully reversed stress sa / (1 - sm / Sut), and the margin of safety at the required cycles is Sf(N) / sigma_rev - 1, with Sf = Se above 1e6 cycles. It is a port of digitalmodel `fatigue.fatigue_margin.fatigue_margin_screen`, part of digitalmodel issue 8062. Locators are chapter-level: equation numbers were not checked against the text. Material strengths are inputs; no material data are held. The mean-stress criteria do not apply to as-welded details: use `sn_fatigue_life` with a DNV-RP-C203 weld class for those. Not established without a yield strength: the Soderberg factor and both yield factors. The inputs below are a synthetic part chosen for hand arithmetic: Se = 0.8 x 225 = 180 MPa.

Prompt:

> A machined steel part with Sut 450 MPa, Sy 300 MPa and an uncorrected endurance limit of 225 MPa (surface factor 0.8) sees 200 MPa alternating on a 50 MPa mean. What are its fatigue factors of safety, and what is its life and margin at 100,000 cycles?

Arguments:

```json
{
  "stress_amplitude_mpa": 200,
  "mean_stress_mpa": 50,
  "ultimate_strength_mpa": 450,
  "yield_strength_mpa": 300,
  "endurance_limit_mpa": 225,
  "surface_and_size_factors": {
    "ka": 0.8
  },
  "cycles": 100000
}
```

Result:

```json
{
  "fatigue_stress_concentration_kf": 1,
  "marin_product": 0.8,
  "surface_and_size_factors": {
    "ka": 0.8
  },
  "corrected_endurance_limit_mpa": 180,
  "local_stress_amplitude_mpa": 200,
  "local_mean_stress_mpa": 50,
  "factor_of_safety": {
    "goodman": 0.8181818181818181,
    "gerber": 0.8911756223350664,
    "soderberg": 0.7826086956521738
  },
  "governing_criterion": "soderberg",
  "governing_factor_of_safety": 0.7826086956521738,
  "first_cycle_yield_factor_of_safety": 1.2,
  "first_cycle_yield_criterion": "Langer line on the Kf-amplified stresses: n = Sy / (sigma_a + |sigma_m|)",
  "elastic_peak_stress_mpa": 250,
  "elastic_peak_yield_factor_of_safety": 1.2,
  "elastic_peak_yield_criterion": "n = Sy / (Kt (sigma_a,nom + |sigma_m,nom|)), the elastic peak, independent of the notch sensitivity",
  "basquin": {
    "a_mpa": 911.25,
    "b": -0.11739417270378749,
    "relation": "Sf = a N^b, 1e3 <= N <= 1e6"
  },
  "equivalent_reversed_stress_mpa": 225,
  "infinite_life": false,
  "life_cycles": 149448.11106274836,
  "fatigue_strength_at_cycles_mpa": 235.86672547880073,
  "margin_of_safety": 0.04829655768355878,
  "margin_criterion": "MS = Sf(N) / sigma_rev - 1 (Goodman equivalent reversed stress)",
  "not_established": []
}
```

The governing factor of safety is 0.783 (Soderberg; Goodman 0.818, Gerber 0.891), so the part does not reach infinite life: the Goodman equivalent reversed stress of 225 MPa is above the corrected endurance limit of 180 MPa. On the S-N line the life is about 149,448 cycles, so at 100,000 cycles the fatigue strength is 235.9 MPa and the margin of safety is 0.0483. First-cycle yield has a factor of 1.2 on Sy = 300 MPa.
