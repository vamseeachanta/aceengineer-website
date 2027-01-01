# `gas_well_flowing_bhp`

`gas_well_flowing_bhp` gives the flowing bottom-hole pressure of a dry-gas well from the flowing wellhead pressure and the gas rate, by two methods: the average temperature and z-factor method and two-step Cullender-Smith with a mid-depth node. Both use the Standing pseudo-criticals, the Brill-Beggs z-factor (its A term ending in -0.101, which the golden cases require) and the fully rough Moody friction factor, with a linear temperature profile from wellhead to bottom. Each implicit pressure is found by bisection. Units are US field units: psia, degF, ft, in and MMscf/d. It is a port of digitalmodel `production_engineering.gas_well_bhp` (`gas_bhp_average_tz` and `gas_bhp_cullender_smith`), part of digitalmodel issue 7836. The inclination is converted with exact radians; the legacy workbook used theta/57.3. The published sources of both methods are not confirmed. The inputs below are golden case 1 of that issue (synthetic inputs).

Prompt:

> A vertical dry-gas well (0 deg from vertical) of gas specific gravity 0.65 flows 3 MMscf/d up 8000 ft of 2.441 in tubing with relative roughness 0.0007. The flowing wellhead pressure is 1000 psia, the wellhead temperature 120 degF and the bottom-hole temperature 180 degF. What is the flowing bottom-hole pressure?

Arguments:

```json
{
  "gas_sg": 0.65,
  "tubing_id_in": 2.441,
  "rel_roughness": 0.0007,
  "md_ft": 8000,
  "inclination_deg": 0,
  "whp_psia": 1000,
  "wht_f": 120,
  "bht_f": 180,
  "rate_mmscfd": 3
}
```

Result:

```json
{
  "pwf_atz_psia": 1261.6202136832158,
  "pwf_cs_psia": 1261.2009364843957,
  "pmf_cs_psia": 1128.6352372862325,
  "ppc_psia": 670.90625,
  "tpc_r": 373.96875,
  "f_moody": 0.018028123633461273,
  "t_avg_r": 610,
  "z_avg": 0.8889229504475958,
  "s": 0.3596173672719078,
  "i_hf": 384.9205285904531,
  "i_mf": 373.03663817959506,
  "i_wf": 362.4477336420478,
  "z_wf": 0.9003023671618826
}
```

Warning: The published sources of both methods and of the Brill-Beggs -0.101 term are not confirmed (digitalmodel #7836).

The flowing bottom-hole pressure is 1261.201 psia by Cullender-Smith (1128.635 psia at mid-depth) and 1261.620 psia by the average T-z method (z 0.889 at the mean temperature of 610 degR and the mean pressure). Both agree with the issue 7836 golden values within 1e-5.

## When the tool returns a pressure

All nine inputs must be finite numbers within the [tool schema](../../../mcp-server/tools/gas-well-flowing-bhp.js); plain number text such as `"8000"` is read as that number. The website requires reduced temperature `Tpr > 0.92` at both ends. A refusal names the colder end, or the wellhead on a tie. [Digitalmodel #8842](https://github.com/vamseeachanta/digitalmodel/pull/8842) limits the engine to `1.1 ≤ Tpr ≤ 2.4`. A website result outside that interval has no engine comparison.

The tool requires positive z at the mean pressure and temperature and at all three Cullender-Smith nodes. Average T-z uses `expm1(s)` to retain friction near horizontal and accepts an absolute residual up to `1e-9 p_wf²`. Cullender-Smith bisects the product `(p_lo − p_up)(I_lo + I_up)` for each half of the well. The product must match `18.75 sg L` within `1e-9 × 18.75 sg L + 1e-12 p_lo (I_lo + I_up)`. The second term accounts for pressure resolution using only the `I_lo + I_up` term of the slope.

With the example changed to 89.99° and zero rate, the second step gives 97500.002086 against 97500. The relative difference of 2.14e-8 is within the 6.78e-8 allowance. The tool also repeats each method over 64 equal sections and warns if either pressure differs by more than 1% from its refined estimate or if refinement fails.

## Continual improvement

Confirm the published range of the z correlation before aligning the website and engine limits.
