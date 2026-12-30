# `plate_anchor_design_check`

`plate_anchor_design_check` checks a plate anchor in clay against its design line tension by DNV-RP-E302 (December 2002), as digitalmodel reads it. It forms the design tension Td = TC,mean gamma_mean + TC,dyn gamma_dyn and its mean part Td,mean = TC,mean gamma_mean (Eq. (2.2), partial factors of Table 3-1 for ULS or ALS and consequence class 1 or 2). It finds the characteristic cyclic loading factor Ucy = KOCR Ucy,Drammen [(Ucy0 / a0)(1 - x) + x] at x = tau_a / su,D = (Td,mean / Td) Ucy (Eqs. (3.11) to (3.19)). The engine iterates from Ucy = 1 to a fixed point and bisects on [0, 1] when a trial leaves that range. The tool then checks Rd = Rs Ucy / gamma_m against Td (Eqs. (3.20) and (3.21)). It is a port of digitalmodel `geotechnical.plate_anchor_cyclic` (`design_line_tension`, `characteristic_cyclic_loading_factor` and `plate_anchor_design_check`), part of digitalmodel issue 7320. The static resistance Rs (Sec. 3.2.1 to 3.2.4) and the clay's two-way mean Ucy0 are the caller's inputs; the tool computes neither. The equation, table and figure locators, the coefficients and the partial factors are as digitalmodel reads the December 2002 text; they are assumed, pending confirmation against an official copy. In that reading the printed slope "-05795" of Eq. (3.13) and "0543" of Eq. (3.16) are taken as -0.5795 and 0.543; that these values reproduce Figures 3-4 and 3-5 is also assumed. When the fixed-point iteration leaves [0, 1] and x - (Td,mean / Td) Ucy(x) has the same sign at x = 0 and x = 1, the equations may have no root or more than one there, so the tool refuses rather than choose one. The edition basis is not established beyond the engine's reading of the December 2002 text. Not covered: keying loss, installation and the minimum depth of Eq. (3.24). The inputs below are synthetic.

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

Td = 1,000 x 1.10 + 500 x 1.50 = 1,850 kN and Td,mean = 1,000 x 1.10 = 1,100 kN (Table 3-1, ULS, class 1). With Ucy0 at the Drammen a0 = 1.2415 - 0.1401 ln 10 = 0.918908, the iteration converges at Ucy = 1.252084, where tau_a / su,D = 1,100 / 1,850 x 1.252084 = 0.744482. Rd = 2,100 x 1.252084 / 1.40 = 1,878.126 kN against Td = 1,850 kN: the margin is 28.126 kN and the utilisation 0.985, so the anchor passes Eq. (3.21).
