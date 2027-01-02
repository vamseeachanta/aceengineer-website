# `shut_in_wellhead_pressure`

`shut_in_wellhead_pressure` gives the shut-in wellhead pressure of a static real-gas column from the bottom-hole pressure, the bottom-hole and surface temperatures, the true vertical depth and the gas composition (N2, CO2, H2S and C1 to C6, mole fractions or percent, normalised to 1). The tool uses Kay mixing with the Wichert-Aziz sour-gas correction for the pseudo-criticals and Hall-Yarborough for the Z factor. Temperature varies linearly with depth. The result is a screening estimate for burst and containment loads.

The tool integrates upward with a default step of 100 ft. Each step uses `p2 = p1 exp(-0.01875 gamma_g dz / (T_avg Z_avg))` until the change is at most 1e-12 of the starting pressure. A positive depth takes at least one step. The tool compares the pressure with a calculation using twice as many steps. If the relative difference exceeds 5e-7, it doubles the step count and repeats the check. It warns on refinement and refuses a step that fails to converge or a check requiring more than 65,536 steps. For example, a 12,000 ft pure CO2 column at 4,500 psia with bottom and surface temperatures of 110 and 60 °F fails to converge at the default step.

This tool is a port of digitalmodel `well.gas_column.pseudo_criticals` and `pressure_profile`, part of digitalmodel issue 7827. The original Hall-Yarborough, Wichert-Aziz and Kay papers remain unconfirmed. The critical properties match digitalmodel. Their attribution to an older GPSA Engineering Data Book table is assumed because the table and edition were unavailable. C7+ is refused. The tool warns outside 1.2 <= Tpr <= 3 or above Ppr = 30. These are assumed engine screening limits. The original Hall-Yarborough fit range remains unverified. The inputs below are golden case 1 of the issue.

Prompt:

> A gas well is 15,000 ft deep with 10,000 psia at the bottom hole, 250 degF at the bottom and 60 degF at surface. The gas is 1 % nitrogen, 90 % methane, 2 % carbon dioxide, 4 % ethane, 2 % propane, 0.5 % isobutane and 0.5 % normal butane. What is the shut-in wellhead pressure?

Arguments:

```json
{
  "composition": { "N2": 1, "C1": 90, "CO2": 2, "C2": 4, "C3": 2, "iC4": 0.5, "nC4": 0.5 },
  "p_bh_psia": 10000,
  "t_bh_f": 250,
  "t_s_f": 60,
  "tvd_ft": 15000
}
```

Result:

```json
{
  "wellhead_pressure_psia": 8049.486716998581,
  "tpc_corrected_r": 362.2414062720417,
  "ppc_corrected_psia": 672.1594909659241,
  "epsilon_r": 3.319493727958344,
  "mw": 18.263960000000004,
  "gamma_g": 0.6306616022099449,
  "z_bottom": 1.387722076178258,
  "gradient_bottom_psi_ft": 0.12000320562342742,
  "z_top": 1.290122919013103,
  "gradient_top_psi_ft": 0.14189308874281215,
  "column_steps": 150
}
```

The shut-in wellhead pressure is 8049.5 psia, so the column holds 1950.5 psi over 15,000 ft. Z is 1.388 at the bottom hole and 1.290 at the wellhead. Report absolute pressure in psia. The gradients in psi/ft describe how pressure varies with depth.

The corrected pseudo-criticals, gas gravity and bottom Z agree within 1e-6 relative with the case 1 values in issue 7827 (362.241406 degR, 672.159491 psia, 0.630662 and 1.387722). The wellhead pressure agrees with 8049.4289 psia within 2e-5 relative. The digitalmodel version used for parity (`a21ee9dc`) stops each step once the change falls below 0.1 psi and keeps the previous estimate. At a 10 ft step this gives a pressure about 101 psi too low (digitalmodel issue 9731). A fourth-order Runge-Kutta integration of the same equation gives 8049.4861 psia.

The method coefficient 0.01875 appears in [SoCalGas Gas Standard 224.070, section 4.3.1](https://docs.cpuc.ca.gov/PublishedDocs/SupDoc/I1906016/3423/370845004.pdf#page=142). The ratio 28.96 / (10.732 x 144) = 0.0187394 is 0.057 % lower and gives 1.06 psi more (8050.5486 psia). The bottom gradient 0.120003 psi/ft sits 2.67e-5 relative above the table value 0.12. The workbook density uses 459.69 for degF to degR and the engine 459.67, which alone gives 0.02 / 709.67 = 2.82e-5. With 459.69 the gradient is 0.1199998, which the table rounds to 0.12. The table comes from a re-implementation of the workbook macros. It checks the port independently of the original papers.

## Continual improvement

Recheck the pressure, top Z and top gradient against digitalmodel when updating the pinned engine. Retain an independent integration check for changes to the step method.
