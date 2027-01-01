# `shut_in_wellhead_pressure`

`shut_in_wellhead_pressure` gives the shut-in wellhead pressure of a static real-gas column from the bottom-hole pressure, the bottom-hole and surface temperatures, the true vertical depth and the gas composition (N2, CO2, H2S and C1 to C6, mole fractions or percent, normalised to 1). The pseudo-criticals come from Kay mixing with the Wichert-Aziz sour-gas correction, the Z factor from Hall-Yarborough, and the column is integrated bottom up in steps of 100 ft with a linear temperature: p2 = p1 exp(-0.01875 gamma_g dz / (T_avg Z_avg)), iterated until the change is at most 1e-12 of the pressure, in at least one step for any positive depth. The step is halved until a column of half the step gives a wellhead pressure within 5e-7 of it, with a warning when the requested step is refined; a column that never agrees (for example pure CO2 below its critical temperature) is refused. It is a port of digitalmodel `well.gas_column.pseudo_criticals` and `pressure_profile`, part of digitalmodel issue 7827. Not established: the Hall-Yarborough, Wichert-Aziz and Kay references have not been checked against the publications, and the critical properties are assumed to come from an older GPSA Engineering Data Book table (table and edition not seen; the values match digitalmodel). C7+ is refused. A warning is given where the column leaves 1.2 <= Tpr <= 3, Ppr <= 30: assumed screening limits, the thresholds of the engine, not established as the original Hall-Yarborough fit range. The result is a screening estimate for burst and containment loads. The inputs below are golden case 1 of the issue.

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

The shut-in wellhead pressure is 8049.5 psia, so the column holds 1950.5 psi over 15,000 ft. Z is 1.388 at the bottom hole and 1.290 at the wellhead. These values equal the issue 7827 golden case 1 (T'pc 362.241406 degR, P'pc 672.159491 psia, gamma_g 0.630662 and Z 1.387722 to 1e-6 relative; wellhead pressure 8049.4289 psia to 2e-5 relative). The workbook behind that table, and digitalmodel, stop each step iteration at an absolute 0.1 psi and keep the previous value, which loses pressure as the steps get smaller (101 psi at 10 ft steps); this tool iterates to convergence (digitalmodel issue 9731). A fourth-order Runge-Kutta integration of the same equation gives 8049.4861 psia. The coefficient 0.01875 is the method coefficient, the one in [SoCalGas Gas Standard 224.070, section 4.3.1](https://docs.cpuc.ca.gov/PublishedDocs/SupDoc/I1906016/3423/370845004.pdf#page=142); 28.96 / (10.732 x 144) = 0.0187394 is 0.057 % lower and gives 1.06 psi more (8050.5486 psia). The bottom gradient 0.120003 psi/ft sits 2.67e-5 relative above the table value 0.12. The workbook density uses 459.69 for degF to degR and the engine 459.67, which alone gives 0.02 / 709.67 = 2.82e-5; with 459.69 the gradient is 0.1199998, which the table rounds to 0.12. That table comes from a re-implementation of the workbook macros and checks the port, not the references.
