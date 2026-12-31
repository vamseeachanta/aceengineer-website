# `compressor_stage_power`

The example stage needs **2054.360 hp** of centrifugal brake power or **1629.828 hp** of reciprocating brake power. The tool returns `null` for `rec_heat_btu_d` at every base and explains why in the warnings.

## Method and limits

This single-stage screen uses digitalmodel `production_engineering.gas_compressor` from #7837. Hall-Yarborough gives the gas compressibility factor with linear pseudo-critical properties `Tpc = 169 + 314 sg` in degR and `Ppc = 708.75 - 57.5 sg` in psia. The power calculations use `degR = degF + 460`.

- The centrifugal stage uses polytropic efficiency `E_p = 0.61 + 0.031 log10(q1)`, recalculated after correcting inlet volume by `z1/z_base` per digitalmodel #8842. Brake power includes a fixed 50 hp bearing and seal allowance.
- The reciprocating stage uses adiabatic compression and the supplied overall efficiency. The specific heat model `cp = 14 sg + 0.01 (T_avg - 100)` uses the mean temperature in degF. The engine also uses that mean as the upper endpoint of the temperature rise, halving the sensible enthalpy increase. Its fixed conversion of 2640 lbmol/d per MMscf/d assumes 14.7 psia and 60 degF.

The full temperature rise runs from suction to discharge. For this linear specific heat model, integrating over that interval gives `cp(T_avg) × (T2 − T1)` in Btu/lbmol. [NASA Glenn](https://www.grc.nasa.gov/www/k-12/airplane/compth.html) and [Purdue ME 200, page 13](https://engineering.purdue.edu/ME200/files/exam_review/Exam_1_Review_S_2020_Filled.pdf#page=13) describe the enthalpy change. The workbook constants remain unconfirmed against Guo, Lyons and Ghalambor (2007), chapter 13, and GPSA section 13. This screen leaves surge, choke, speed, rod load and volumetric efficiency for separate checks.

Hall-Yarborough z is assumed valid for reduced temperatures of 1 to 3 and reduced pressures up to 24. This range is assumed: no published statement of it was confirmed. The tool refuses a suction reduced temperature `(T1 + 460)/Tpc` below 1, where the gas may be a dense liquid. digitalmodel does not refuse these states. Any other evaluated state outside the range adds a warning naming it: suction, first-pass discharge or base. For example, 0.6 gravity gas from 10000 to 20000 psia gives a discharge reduced pressure of 20000/674.25 = 29.663.

## Inputs

Supply finite numbers. Through tools/call, numeric text such as `"24"` is also read as a number (#925). The tool checks the following limits before calculation, and also refuses a suction reduced temperature below 1.

| Input | Accepted range |
|---|---|
| Gas rate | Above 0 through 2000 MMscf/d |
| Suction temperature and optional base temperature | −100 to 500 degF, with a base default of 60 degF |
| Suction pressure | Above 0 through 10000 psia |
| Discharge pressure | Above suction through 20000 psia |
| Gas specific gravity | Above 0 through 2 |
| Specific heat ratio | Above 1 through 2 |
| Reciprocating efficiency | Above 0 through 1 |
| Optional base pressure | Above 0 through 20 psia, default 14.7 psia |

## Worked example

The inputs are synthetic golden case 1 from digitalmodel #7837.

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
  "rec_heat_btu_d": null
}
```

Warning: The method sources (Guo, Lyons and Ghalambor 2007, ch. 13; GPSA section 13) and the linear pseudo-critical pair are not confirmed against their editions (digitalmodel #7837).

Warning: Screening only: the centrifugal efficiency comes from the inlet-volume correlation and the 50 hp bearing and seal allowance is fixed; neither is a vendor performance curve.

Warning: rec_heat_btu_d is not reported because the engine uses only half the temperature rise. Its fixed molar conversion also assumes a base of 14.7 psia and 60 degF.

The centrifugal stage needs 2054.360 hp brake power (2004.360 hp gas power, polytropic efficiency 0.710, discharge 297.6 degF, head 55617.5 lbf ft/lbm). The reciprocating stage needs 1629.828 hp at an overall efficiency of 0.82 (55.686 hp per MMscf/d, discharge 222.4 degF). Both agree with the issue 7837 golden values (centrifugal fields as revised by #8842) within 1e-6 relative or 5e-7 absolute.

For a hand check of the reciprocating power, the exponent z1 (k - 1)/k = 0.973603 x 0.28/1.28 = 0.212975656, the ratio term 3^0.212975656 = 1.263616, w = (1.28/0.28) x 3.027 x (14.7/520) x 540 x 0.263616 = 55.686 hp per MMscf/d and the brake power 24 x 55.686/0.82 = 1629.8 hp.

## Continual improvement

Recheck the full temperature rise and the molar flow at different bases when digitalmodel revises the heat calculation.
