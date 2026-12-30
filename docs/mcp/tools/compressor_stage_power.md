# `compressor_stage_power`

`compressor_stage_power` gives the power of one gas compressor stage for a centrifugal machine (polytropic) and for a reciprocating machine (adiabatic, with the user's overall efficiency), from the gas rate at base conditions and the suction and discharge conditions. The z factor comes from Hall-Yarborough with the linear pseudo-critical pair Tpc = 169 + 314 sg degR and Ppc = 708.75 - 57.5 sg psia. The centrifugal polytropic efficiency comes from the inlet-volume correlation E_p = 0.61 + 0.031 log10(q1), and the brake power adds a fixed 50 hp bearing and seal allowance. Units are US field units: MMscf/d, psia, degF, hp and lbf ft/lbm, with degR = degF + 460 inside the formulas, except the mean temperature T_avg in the specific-heat expression cp = 14 sg + 0.01 (T_avg - 100), which is in degF. The reciprocating heat of compression `rec_heat_btu_d` uses the engine's fixed 2640 lbmol/d per MMscf/d, which holds only at a base of 14.7 psia and 60 degF; at any other base the tool returns null for it with a warning. It is a port of digitalmodel `production_engineering.gas_compressor` (`centrifugal_stage_power` and `reciprocating_stage_power`), part of digitalmodel issue 7837, with the centrifugal inlet volume corrected by z1/z_base as revised in digitalmodel #8842. The method sources (Guo, Lyons and Ghalambor 2007, ch. 13; GPSA section 13) are not confirmed against their editions. Screening level: no surge, choke, speed, rod load or volumetric efficiency check. The inputs below are golden case 1 of that issue (synthetic inputs).

Prompt:

> A stage compresses 24 MMscf/d of 0.66 gravity gas from 150 psia and 80 degF to 450 psia, with k = 1.28. What brake horsepower does a centrifugal stage need, and a reciprocating stage of overall efficiency 0.82?

Arguments:

```json
{
  "rate_mmscfd": 24,
  "suction_t_f": 80,
  "suction_p_psia": 150,
  "discharge_p_psia": 450,
  "gas_sg": 0.66,
  "k_ratio": 1.28,
  "reciprocating_efficiency": 0.82
}
```

Result:

```json
{
  "tpc_linear_r": 376.24,
  "ppc_linear_psia": 670.8,
  "z1": 0.9736029189326898,
  "cen_inlet_acfm": 1696.153846153846,
  "cen_ep_first": 0.7101134224864076,
  "cen_t2_first_f": 297.47912153624145,
  "cen_z2": 0.9794044916172584,
  "cen_inlet_corrected_acfm": 1656.2313075418488,
  "cen_ep": 0.7097927506838089,
  "cen_exponent": 0.30818855192485123,
  "cen_t2_f": 297.59494535354463,
  "cen_gas_hp": 2004.3602249651835,
  "cen_brake_hp": 2054.3602249651835,
  "cen_poly_head_ft_lbf_lbm": 55617.512168760775,
  "rec_hp_per_mmscfd": 55.68577852060074,
  "rec_brake_hp": 1629.827664017583,
  "rec_t2_f": 222.35277753547632,
  "rec_t_avg_f": 151.17638876773816,
  "rec_cp_btu_lbmol_f": 9.751763887677381,
  "rec_heat_btu_d": 43977880.59290303
}
```

Warning: The method sources (Guo, Lyons and Ghalambor 2007, ch. 13; GPSA section 13) and the linear pseudo-critical pair are not confirmed against their editions (digitalmodel #7837).

Warning: Screening only: the centrifugal efficiency comes from the inlet-volume correlation and the 50 hp bearing and seal allowance is fixed; neither is a vendor performance curve.

The centrifugal stage needs 2054.360 hp brake power (2004.360 hp gas power, polytropic efficiency 0.710, discharge 297.6 degF, head 55617.5 lbf ft/lbm). The reciprocating stage needs 1629.828 hp at an overall efficiency of 0.82 (55.686 hp per MMscf/d, discharge 222.4 degF). Both agree with the issue 7837 golden values (centrifugal fields as revised by #8842) within 1e-6 relative or 5e-7 absolute.

Hand check of the reciprocating power: the exponent z1 (k - 1)/k = 0.973603 x 0.28/1.28 = 0.212975656, the ratio term 3^0.212975656 = 1.263616, w = (1.28/0.28) x 3.027 x (14.7/520) x 540 x 0.263616 = 55.686 hp per MMscf/d and the brake power 24 x 55.686/0.82 = 1629.8 hp.
