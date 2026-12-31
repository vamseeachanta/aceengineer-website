# `plate_anchor_design_check`

`plate_anchor_design_check` checks whether a plate anchor in clay meets Rd − Td ≥ 0. It refuses to give a resistance or verdict if the cyclic loading equations do not establish a unique solution on [0, 1].

## Inputs

Supply finite JSON numbers for static resistance Rs in (0, 1,000,000] kN and for mean and dynamic tensions, each in [0, 1,000,000] kN. At least one tension must be positive. Use `ULS` or `ALS` and `CC1` or `CC2`. The equivalent cycle count Neqv is in [1, 1000], the clay's two-way mean Ucy0 in (0, 3] and OCR in [1, 100]. Only OCR may be omitted. It defaults to 1.

## Method

The tool ports `design_line_tension`, `characteristic_cyclic_loading_factor` and `plate_anchor_design_check` from digitalmodel `geotechnical.plate_anchor_cyclic` (issue 7320). It uses the engine's reading of [DNV-RP-E302, December 2002](https://rules.dnv.com/docs/pdf/DNVPM/codes/docs/2002-12/RP-E302.pdf). The tool treats the locators, factors and coefficients as assumptions. In particular it reads the printed “-05795” and “0543” in Eqs. (3.13) and (3.16) as −0.5795 and 0.543. Agreement with Figures 3-4 and 3-5 is also assumed.

1. Eq. (2.2) and Table 3-1 give Td,mean = TC,mean gamma_mean and Td = Td,mean + TC,dyn gamma_dyn.
2. Eqs. (3.11) to (3.19) give Ucy(x) = KOCR Ucy,Drammen [(Ucy0 / a0)(1 − x) + x] with x = tau_a / su,D = (Td,mean / Td) Ucy(x).
3. Before iteration, the tool checks g(x) = x − (Td,mean / Td) Ucy(x) on [0, 1]. Equal nonzero endpoint signs do not establish a unique root. Opposite signs can still enclose three roots. The tool subdivides intervals where a bound on the second derivative allows two roots, so it can detect closely spaced crossings. It refuses if it finds multiple roots or cannot resolve them within numerical precision or the subdivision limit. This check is an additional safeguard in the tool.
4. For a unique root the tool iterates from Ucy = 1 and uses bisection if the iteration leaves the range or fails to converge. It compares Rd = Rs Ucy / gamma_m with Td using Eqs. (3.20) and (3.21). The caller supplies Rs (Secs. 3.2.1 to 3.2.4). The calculation excludes keying loss, installation and the minimum depth in Eq. (3.24).

## Synthetic example

Prompt:

> A plate anchor in clay has a static resistance of 2,100 kN. The characteristic mean line tension is 1,000 kN and the dynamic part 500 kN, at ULS in consequence class CC1, with 10 equivalent cycles and a two-way mean cyclic loading factor of 0.9189078284715342 for the clay. Does the anchor pass the DNV-RP-E302 design check?

Arguments:

```json
{
  "static_resistance_kn": 2100,
  "mean_tension_kn": 1000,
  "dynamic_tension_kn": 500,
  "limit_state": "ULS",
  "consequence_class": "CC1",
  "neqv": 10,
  "ucy0": 0.9189078284715342
}
```

Result:

```json
{
  "design_tension_kn": 1850.0,
  "design_mean_tension_kn": 1100.0,
  "gamma_mean": 1.1,
  "gamma_dyn": 1.5,
  "gamma_m": 1.4,
  "cyclic_loading_factor_ucy": 1.2520840292232287,
  "tau_ratio": 0.7444823957543523,
  "ucy_drammen": 1.2520840292232644,
  "kocr": 1.0,
  "ucy_solver": "fixed point (Sec. 3.2.5.3 Steps 1-5)",
  "characteristic_resistance_kn": 2629.3764613687804,
  "design_resistance_kn": 1878.1260438348434,
  "margin_kn": 28.126043834843358,
  "utilisation": 0.9850244109402719,
  "resistance_adequate": true
}
```

Warning: Eq. (3.11) is fitted to Drammen clay; Ucy0 sets the clay in question (Eq. (3.19))

Td = 1,000 x 1.10 + 500 x 1.50 = 1,850 kN and Td,mean = 1,000 x 1.10 = 1,100 kN (Table 3-1, ULS, class 1). With Ucy0 at the Drammen a0 = 1.2415 - 0.1401 ln 10 = 0.918908, the iteration converges at Ucy = 1.252084, where tau_a / su,D = 1,100 / 1,850 x 1.252084 = 0.744482. Rd = 2,100 x 1.252084 / 1.40 = 1,878.126 kN against Td = 1,850 kN. The margin is 28.126 kN and the utilisation is 0.985, so the anchor passes Eq. (3.21).

## Continual improvement

Check the cyclic factor against a published worked example when one becomes available.
