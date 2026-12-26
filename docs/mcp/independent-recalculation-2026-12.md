# Independent recalculation of the MCP tools, 20 December 2026

**Two errors affected `bollard_pull_required`, and both are now corrected. All 658 comparisons across 210 cases and the 42 tools of 20 December meet the 0.1% criterion.** First, when local gravity differed from standard gravity, all five forces used local gravity as the tonne-force divisor. At 9.7 m/s² that overstated the required pull by 0.051213 tf. Second, the air density was 1.22 kg/m³, 0.164% below the 1.222 kg/m³ of the cited DNV-OS-C301 Ch. 2 Sec. 1 B101. That understated every wind force by 0.164%. The worked barge example at standard gravity now needs 18.553523 tf instead of 18.548097 tf. Recalculate earlier tow screens that supplied a gravity other than 9.80665 m/s², or that were close to a tug's rated pull.

## Which calculation was right

### Tonne-force conversion

The independent calculation was right. A [kilogram-force is 9.80665 N](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9), so one tonne-force is always 9806.65 N. DNV-RP-H103 (2011) §7.2.6.4 uses local gravity in the wave force. Changing that input cannot change the unit used for wind and current. The engine correction is [digitalmodel #5497](https://github.com/vamseeachanta/digitalmodel/commit/e42666b857b89137033e50d7940e1f97ceebb6b8) and the website correction is [#527](https://github.com/vamseeachanta/aceengineer-website/commit/2fdee64552f497bba2e646839870844469200cb5).

### Air density

The cited clause was right. DNV-OS-C301 (April 2011 and April 2012 editions), Ch. 2 Sec. 1 B101, p. 12, gives the wind force as 0.5 C<sub>s</sub> C<sub>h</sub> ρ V² A with "the air mass density (1.222 kg/m3)". The engine and the tool used 1.22 kg/m³. The engine correction is [digitalmodel #6558](https://github.com/vamseeachanta/digitalmodel/commit/d03c3d45b3c8ee673d547ef166e9c8ad596f09b8). This change moves the tool to 1.222 kg/m³ to match. An earlier version of this audit used 1.22 kg/m³ in the independent wind force as well, so it checked arithmetic only for wind. The independent wind force now uses 1.222 kg/m³.

Case 5 has 0.5 × 1.222 × 10² × 100 = 6110 N of wind and 20500 N of current. The 8 m beam, 1 m wave height and unit reflection give 1025 × 9.7 = 9942.5 N of drift. Divide the total 36552.5 N by 0.8 efficiency and by 9806.65 N/tf. Both original implementations used 6100 N of wind and divided by 9700 N/tf. The [Node tests](../../tests/js/mcp-tool-bollard-pull-required.test.js) fail on either original.

| Case | Force (tf) | Original tool | After gravity correction | Final tool and independent | Gravity change | Air density change | Original error (%) |
|---|---|---:|---:|---:|---:|---:|---:|
| 1, g = 9.81 | Wind | 2.647288073 | 2.648192400 | 2.652533699 | +0.000904327 | +0.004341299 | −0.197759 |
| 1 | Current | 4.237920489 | 4.239368184 | 4.239368184 | +0.001447695 | 0 | −0.034149 |
| 1 | Wave drift | 7.950916800 | 7.953632872 | 7.953632872 | +0.002716072 | 0 | −0.034149 |
| 1 | Tow | 14.836125363 | 14.841193456 | 14.845534755 | +0.005068094 | +0.004341299 | −0.063382 |
| 1 | Required pull | 18.545156703 | 18.551491820 | 18.556918444 | +0.006335117 | +0.005426624 | −0.063382 |
| 5, g = 9.7 | Wind | 0.628865979 | 0.622026890 | 0.623046606 | −0.006839089 | +0.001019716 | +0.934019 |
| 5 | Current | 2.113402062 | 2.090418237 | 2.090418237 | −0.022983825 | 0 | +1.099485 |
| 5 | Wave drift | 1.025000000 | 1.013852845 | 1.013852845 | −0.011147155 | 0 | +1.099485 |
| 5 | Tow | 3.767268041 | 3.726297971 | 3.727317687 | −0.040970070 | +0.001019716 | +1.071826 |
| 5 | Required pull | 4.709085052 | 4.657872464 | 4.659147109 | −0.051212587 | +0.001274645 | +1.071826 |

Table 1. The original tool is website `4bb065f`: air 1.22 kg/m³ and local gravity as the tonne-force divisor. The gravity correction scales each original force by g/9.80665. The air density correction scales each wind force by 1.222/1.22, up 0.163934%. Original error is original divided by final, minus one. Cases 2–4 use standard gravity, so only the air density change affects them, and only case 2 has wind. The [worked barge example](tools/bollard_pull_required.md) uses case 1. The bridle check in the engine test uses 5/8 of case 1 tow force per leg, now 9.278459222 tf, up 0.005880870 tf from the original. The bridle formula is unchanged.

### Cash flow timing

The tool was right. The initial independent estimate spread the terminal receipt over its period. The [cash flow convention](tools/cash_flow_value.md) places each receipt at period end. A single terminal receipt therefore pays back at its period number. The revised reference uses that date. The tool and engine did not change.

| Case | Initial estimate (periods) | Tool and corrected reference | Tool minus initial | Initial discrepancy (%) |
|---|---:|---:|---:|---:|
| 1 | 0.833333 | 1 | +0.166667 | +20 |
| 2 | 2.666667 | 3 | +0.333333 | +12.5 |
| 3 | 5.952381 | 6 | +0.047619 | +0.8 |
| 4 | 11.869565 | 12 | +0.130435 | +1.098901 |
| 5 | 1.909091 | 2 | +0.090909 | +4.761905 |

Table 2. The initial estimate was n − 1 + 1/receipt for a unit outflow at time zero. Cases 3 and 4 use months. The others use years.

## Reproduction and scope

Run from the website root with Python 3.12 and Node. The first command prints the two tables below. It checks the 42 tools of 20 December 2026 and fails if one of them is missing from the server. Tools added to the server later are outside this audit. The second prints the exact inputs in case order.

```sh
python3.12 -B scripts/mcp-recalculation/check.py
python3.12 -B scripts/mcp-recalculation/check.py --inputs
```

The [runner](../../scripts/mcp-recalculation/check.py) builds all independent values before sending only case identifiers and arguments to the [local JSON-RPC handler](../../scripts/mcp-recalculation/measure.js). The Python methods use the standard library. They import neither implementation and read no expected-output fixtures. The original revisions were website `4bb065f` and digitalmodel `d28bf0239`. The final table uses the corrected local tool. The [parity fixture](../../tests/parity/mcp-parity/bollard_pull_required.json) for `bollard_pull_required` is generated from digitalmodel main at `18989cf1fc57`, which carries both engine corrections.

Each tool has five distinct cases. Case 5 reaches the stated input or method limit. The comparison covers the listed quantities and assumptions. It does not certify a design, every option or an entire standard. For example, intact stability uses centred, untrimmed hulls. The [separate trim correction](https://github.com/vamseeachanta/aceengineer-website/pull/471) is outside those cases. `code_values_needed` returns metadata. Its five checks cover plate reference thickness, capacity and three class factors.

Difference is tool minus independent in the named units. Divide by the absolute independent value and multiply by 100 for percent. Values show 12 significant digits and differences use unrounded numbers. A percentage against zero is **not established**. For those 27 quantities the absolute tolerance is 1e−10 in the named units. The largest residual at zero is 1.42e−14 m of grounded line for a fully suspended catenary. The largest relative difference is 0.001377% on kick volume. The geometric divisor is 42 × 231 / (3π) = 1029.41417 in² ft/bbl. The screen uses 1029.4. Anode resistances are returned to six decimal places.

### Source notes

- The [BSEE comparison of offshore pipeline criteria](https://www.bsee.gov/sites/bsee.gov/files/smithpaper.pdf#page=7) gives the burst equations. The [EPRG presentation](https://research.prci.org/File.aspx?id=244778#page=10) gives the collapse cubic. The independent calculation solves it trigonometrically. For [corrosion](https://www.bsee.gov/sites/bsee.gov/files/tap-technical-assessment-program/378ad.pdf#page=34), the hot case supplies a synthetic tensile reduction.
- DNV-OS-F101 (2013) §5 supplies the containment basis and class factors. Low class assumes the system test governs, with a 3% increase and the operating strength factor. The material and incidental pressure factors are 1.15 and 1.10. Equivalence to another edition is not established. The B31 stresses, factors and allowances are synthetic inputs. The current edition basis for those factors is not established.
- For fatigue the two stress bins stay on opposite sides of the D curve knee. Anode depletion uses the stated cylindrical approximation and 2750 kg/m³ alloy density. The pile adhesion method, API RP 2GEO 1st edition (2011) §8.1.3, uses a closed tip; the section number is the one digitalmodel cites, and the published text was not checked. The [heave calculation](https://www.ocw.mit.edu/courses/2-019-design-of-ocean-systems-spring-2011/552035fd61566ad1df7a932795a2eb00_MIT2_019S11_DVL2.pdf#page=3) includes the added mass in the oscillator. J-tube tension follows capstan equilibrium for a neutrally buoyant line. A governing J-tube code clause is not established.
- The data checks use [public snapshots](../../mcp-server/data/) as inputs. They check arithmetic on the stored rows. Independent confirmation of snapshot completeness is not established. Field GC478 totals combine BSEE OGOR-A files `ogora2022delimit.zip` through `ogora2025delimit.zip` and `ogoradelimit.zip`, retrieved 25 November 2026. The last file covers nine months. The [source manifest](../../mcp-server/data/bsee_annual_production.json) gives each file and date. BOEM lease checks use the 19 December 2026 register, before pagination, retaining duplicate share rows. Flagged totals are record sums. Valid ownership is not established by that sum.
- Escalation uses [machinery](https://fred.stlouisfed.org/series/PCU333132333132) and [drilling](https://fred.stlouisfed.org/series/PCU213111213111) annual indices, with provisional 2026 data. The scope comparison uses counts alone. [Wind LCOE](https://www.nrel.gov/docs/fy20osti/74598.pdf#page=17) is normalised to one unit of capital and annual operations of 2% of capital. Cash flows use a unit outflow and a single receipt. The [IRR](https://numpy.org/numpy-financial/latest/_api_stubs/numpy_financial.irr.html) follows directly from that receipt.
- Array positions in the quantity column start at zero. The methods link to their input sets and calculations. Engineering screens require qualified review before use.

## Methods and limits

| Calculation and inputs | Basis and case 5 limit |
|---|---|
| [berthing_energy](../../scripts/mcp-recalculation/marine.py#L51) | PIANC WG33 (2002), normal kinetic energy with three modifiers. Approach speed reaches 5 m/s. |
| [bollard_pull_required](../../scripts/mcp-recalculation/marine.py#L8) | DNV-OS-C301 B101 and RP-H103 §§3.2.4, 7.2.6. Sum forces in N. Local gravity reaches 9.7 m/s². |
| [bsee_lease_history](../../scripts/mcp-recalculation/records.py#L25) | BOEM register. Count rows and sum current shares where repeated records trigger a flag. First row reaches 1. |
| [bsee_production_lookup](../../scripts/mcp-recalculation/records.py#L12) | BSEE OGOR-A, field GC478. Sum reported annual records through the partial 2026 data limit. |
| [cash_flow_value](../../scripts/mcp-recalculation/series.py#L91) | NPV at time zero, single terminal receipt. Solve IRR by taking the nth root. Annual discount reaches −99%. |
| [casing_kick_tolerance](../../scripts/mcp-recalculation/structures.py#L180) | Static shoe pressure balance, vertical annulus. Kick intensity reaches 0 ppg. Code clause not established. |
| [cathodic_protection_anode_design](../../scripts/mcp-recalculation/structures.py#L142) | DNV-RP-B401 (2010) §§7.7–7.9, long stand-off Al anodes. Resistivity reaches 1 Ω m. |
| [code_values_needed](../../scripts/mcp-recalculation/records.py#L79) | Metadata only. Check D in air, B401 Al capacity and F101 class factors through the highest class. |
| [corrosion_capacity](../../scripts/mcp-recalculation/pipelines.py#L210) | DNV-RP-F101 Part B, axial defect. Depth reaches 85% of wall. |
| [cost_escalation_factor](../../scripts/mcp-recalculation/records.py#L45) | BLS PPIs for drilling and machinery. Equal growth weights to 2026. Base reaches 1998. |
| [cost_scope_crosscheck](../../scripts/mcp-recalculation/records.py#L57) | Sanctioned register, well counts by development type. Inclusive deciles. Well count reaches 500. |
| [current_drag](../../scripts/mcp-recalculation/marine.py#L68) | DNV-RP-C205 §6.7.1.5, log interpolation between smooth and rough limits at Re > 10⁶. k/D reaches 0.1. |
| [decline_and_eur](../../scripts/mcp-recalculation/series.py#L48) | Arps (1945). Calendar fit and uniform 365.25/12 day forecast. Forecast cap reaches one month. |
| [jtube_pull_in](../../scripts/mcp-recalculation/marine.py#L174) | Sliding string on a 90° arc. Neutral buoyancy gives the capstan equation. Friction reaches zero. |
| [mooring_catenary](../../scripts/mcp-recalculation/marine.py#L111) | LibreTexts §19.3. Parameterise by suspended length with H/w = 100 m. Total length reaches 50000 m. |
| [morison_pipe_loads](../../scripts/mcp-recalculation/marine.py#L85) | Morison force on a fixed cylinder and quadratic lift. Velocity reaches −20 m/s. |
| [mudmat_bearing_capacity](../../scripts/mcp-recalculation/structures.py#L96) | Brinch Hansen (1970), undrained surface mat, eccentric vertical load. Width reaches 0.1 m. |
| [ovality_collapse](../../scripts/mcp-recalculation/pipelines.py#L163) | EPRG (2022) §3.1 Eq. 3. Trigonometric cubic solution. Initial ovality reaches 5%. |
| [pile_axial_capacity_clay](../../scripts/mcp-recalculation/structures.py#L65) | API RP 2GEO §8.1.3, closed pile. Strength ratios span the adhesion cap and both exponents. Length reaches 100 m. |
| [pipe_bending_external_pressure](../../scripts/mcp-recalculation/pipelines.py#L95) | API RP 1111 (2009) Eqs. 13–15, strain and pressure interaction. D/t reaches 50. |
| [pipe_burst](../../scripts/mcp-recalculation/pipelines.py#L23) | API RP 1111 (2009) §4.3.1, both wall regimes. Last case has zero net pressure and D/t = 15. |
| [pipe_collapse](../../scripts/mcp-recalculation/pipelines.py#L75) | API RP 1111 (2009) Eqs. 9–12. Compare yield and elastic interaction with head at up to 4000 m. |
| [pipe_combined_loading](../../scripts/mcp-recalculation/pipelines.py#L46) | API RP 1111 (2009) Eq. 8, resultant of normalised loads. External pressure reaches zero. |
| [pipe_pressure_containment_dnv](../../scripts/mcp-recalculation/pipelines.py#L184) | DNV F101 §5 containment model, low-class test assumption. Fabrication deduction reaches 50%. |
| [pipe_wall_thickness](../../scripts/mcp-recalculation/pipelines.py#L234) | ASME B31.1, B31.3 §304.1.2, B31.4 and B31.8 straight pipe equations in that order. Mill deduction reaches 30%. |
| [propagating_buckle](../../scripts/mcp-recalculation/pipelines.py#L147) | API RP 1111 (2009) §4.3.2.3, propagation and 80% arrestor threshold. Water density reaches 1100 kg/m³. |
| [scatter_workability](../../scripts/mcp-recalculation/series.py#L31) | Weighted occurrences. The three column subtotals include Hs equality. Limit reaches zero. |
| [seabed_pressure](../../scripts/mcp-recalculation/marine.py#L231) | Hydrostatics and SI conversions. Column height reaches 12000 m. |
| [semisub_heave](../../scripts/mcp-recalculation/structures.py#L39) | Faltinsen Chs. 3–4, deep water, damped oscillator and integrated face pressure at 15 s. Added mass reaches zero. |
| [semisub_stability](../../scripts/mcp-recalculation/structures.py#L6) | SNAME PNA I Ch. II. Centred intact boxes, no trim, parallel axes. KG reaches the keel (0 m). |
| [slay_strain](../../scripts/mcp-recalculation/pipelines.py#L120) | Outer fibre geometry and API RP 1111 (2009) Eqs. 13–17. Sagbend radius reaches 10D. |
| [sling_tension](../../scripts/mcp-recalculation/marine.py#L132) | Two-leg equilibrium. Resolve half the load vertically. Angle from vertical reaches 0°. |
| [sn_fatigue_life](../../scripts/mcp-recalculation/structures.py#L121) | DNV-RP-C203 (2011) §2.4, Table 2-1, D in air. Two-bin Miner sum, both slopes. Thickness reaches 200 mm. |
| [snapback_energy](../../scripts/mcp-recalculation/marine.py#L147) | Hooke's law, area of the load-extension triangle. Load reaches the breaking load. |
| [stability_weight](../../scripts/mcp-recalculation/pipelines.py#L300) | DNV-RP-F109 §3.6.2, lateral and uplift equilibrium. Horizontal load reaches zero. |
| [submerged_pipe_weight](../../scripts/mcp-recalculation/pipelines.py#L280) | DNV-RP-F109 §§1.5, 2.3, mass balance with Archimedes buoyancy. Coating reaches zero thickness. |
| [tank_sloshing_period](../../scripts/mcp-recalculation/marine.py#L211) | API 650 E.4.5.2, first convective mode in SI. Liquid height reaches 0.1 m. |
| [thermal_growth](../../scripts/mcp-recalculation/pipelines.py#L271) | OpenStax University Physics 2 §1.3, constant thermal expansion. Temperature change reaches −300 °C. |
| [towline_load](../../scripts/mcp-recalculation/marine.py#L158) | DNV-ST-N001 §11.13.3, Table 11-18 and bridle increment. Pull reaches 1000 tf. |
| [wave_number](../../scripts/mcp-recalculation/marine.py#L220) | Airy dispersion. Prescribe wavelength and solve for input period. Depth reaches 12000 m. |
| [weather_window](../../scripts/mcp-recalculation/series.py#L9) | Contiguous Hs runs, job hours including contingency (N001 §2.6.7.1 context). Sampling reaches 0.5 h. |
| [wind_lcoe](../../scripts/mcp-recalculation/series.py#L112) | NREL fixed charge method. Unit capital and annual operating fraction. Full-load hours reach 8760. |

## Recalculation by quantity

| Tool | Case | Quantity | Independent | Tool value | Difference | Difference (%) |
|---|---:|---|---:|---:|---:|---:|
| berthing_energy | 1 | berthing_energy_kj | 0 | 0 | 0 | not established |
| berthing_energy | 1 | utilisation | 0 | 0 | 0 | not established |
| berthing_energy | 2 | berthing_energy_kj | 7.15008 | 7.15008 | 0 | 0 |
| berthing_energy | 2 | utilisation | 0.044688 | 0.044688 | 0 | 0 |
| berthing_energy | 3 | berthing_energy_kj | 69.825 | 69.825 | 0 | 0 |
| berthing_energy | 3 | utilisation | 0.43640625 | 0.43640625 | 0 | 0 |
| berthing_energy | 4 | berthing_energy_kj | 547.428 | 547.428 | 0 | 0 |
| berthing_energy | 4 | utilisation | 3.421425 | 3.421425 | 0 | 0 |
| berthing_energy | 5 | berthing_energy_kj | 27930 | 27930 | 0 | 0 |
| berthing_energy | 5 | utilisation | 174.5625 | 174.5625 | 0 | 0 |
| bollard_pull_required | 1 | wind_force_tf | 2.65253369907 | 2.65253369907 | 0 | 0 |
| bollard_pull_required | 1 | current_force_tf | 4.23936818383 | 4.23936818383 | 0 | 0 |
| bollard_pull_required | 1 | wave_drift_force_tf | 7.95363287239 | 7.95363287239 | -8.88178e-16 | -1.1167e-14 |
| bollard_pull_required | 1 | tow_force_tf | 14.8455347553 | 14.8455347553 | 1.77636e-15 | 1.19656e-14 |
| bollard_pull_required | 1 | required_bollard_pull_tf | 18.5569184441 | 18.5569184441 | 3.55271e-15 | 1.9145e-14 |
| bollard_pull_required | 2 | wind_force_tf | 1.17890386625 | 1.17890386625 | 0 | 0 |
| bollard_pull_required | 2 | current_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 2 | wave_drift_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 2 | tow_force_tf | 1.17890386625 | 1.17890386625 | 0 | 0 |
| bollard_pull_required | 2 | required_bollard_pull_tf | 1.47362983282 | 1.47362983282 | 0 | 0 |
| bollard_pull_required | 3 | wind_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 3 | current_force_tf | 10.0340075357 | 10.0340075357 | 0 | 0 |
| bollard_pull_required | 3 | wave_drift_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 3 | tow_force_tf | 10.0340075357 | 10.0340075357 | 0 | 0 |
| bollard_pull_required | 3 | required_bollard_pull_tf | 12.5425094196 | 12.5425094196 | 0 | 0 |
| bollard_pull_required | 4 | wind_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 4 | current_force_tf | 0 | 0 | 0 | not established |
| bollard_pull_required | 4 | wave_drift_force_tf | 12.4233075 | 12.4233075 | -1.77636e-15 | -1.42986e-14 |
| bollard_pull_required | 4 | tow_force_tf | 12.4233075 | 12.4233075 | -1.77636e-15 | -1.42986e-14 |
| bollard_pull_required | 4 | required_bollard_pull_tf | 15.529134375 | 15.529134375 | -3.55271e-15 | -2.28777e-14 |
| bollard_pull_required | 5 | wind_force_tf | 0.62304660613 | 0.62304660613 | 1.11022e-16 | 1.78193e-14 |
| bollard_pull_required | 5 | current_force_tf | 2.0904182366 | 2.0904182366 | 4.44089e-16 | 2.1244e-14 |
| bollard_pull_required | 5 | wave_drift_force_tf | 1.01385284475 | 1.01385284475 | -2.22045e-16 | -2.19011e-14 |
| bollard_pull_required | 5 | tow_force_tf | 3.72731768749 | 3.72731768749 | 0 | 0 |
| bollard_pull_required | 5 | required_bollard_pull_tf | 4.65914710936 | 4.65914710936 | 0 | 0 |
| bsee_lease_history | 1 | row_count | 25 | 25 | 0 | 0 |
| bsee_lease_history | 2 | row_count | 28 | 28 | 0 | 0 |
| bsee_lease_history | 3 | row_count | 76 | 76 | 0 | 0 |
| bsee_lease_history | 3 | interest_check.failures.0.total_pct | 200 | 200 | 0 | 0 |
| bsee_lease_history | 4 | row_count | 166 | 166 | 0 | 0 |
| bsee_lease_history | 4 | interest_check.failures.0.total_pct | 300 | 300 | 0 | 0 |
| bsee_lease_history | 5 | row_count | 42 | 42 | 0 | 0 |
| bsee_lease_history | 5 | interest_check.failures.0.total_pct | 200 | 200 | 0 | 0 |
| bsee_production_lookup | 1 | total.oil_bbl | 5707181 | 5707181 | 0 | 0 |
| bsee_production_lookup | 1 | total.gas_mcf | 3952799 | 3952799 | 0 | 0 |
| bsee_production_lookup | 1 | total.water_bbl | 123305 | 123305 | 0 | 0 |
| bsee_production_lookup | 2 | total.oil_bbl | 17220392 | 17220392 | 0 | 0 |
| bsee_production_lookup | 2 | total.gas_mcf | 11534567 | 11534567 | 0 | 0 |
| bsee_production_lookup | 2 | total.water_bbl | 575172 | 575172 | 0 | 0 |
| bsee_production_lookup | 3 | total.oil_bbl | 27231300 | 27231300 | 0 | 0 |
| bsee_production_lookup | 3 | total.gas_mcf | 18051454 | 18051454 | 0 | 0 |
| bsee_production_lookup | 3 | total.water_bbl | 1268671 | 1268671 | 0 | 0 |
| bsee_production_lookup | 4 | total.oil_bbl | 38914125 | 38914125 | 0 | 0 |
| bsee_production_lookup | 4 | total.gas_mcf | 26593692 | 26593692 | 0 | 0 |
| bsee_production_lookup | 4 | total.water_bbl | 1963575 | 1963575 | 0 | 0 |
| bsee_production_lookup | 5 | total.oil_bbl | 45380179 | 45380179 | 0 | 0 |
| bsee_production_lookup | 5 | total.gas_mcf | 31209180 | 31209180 | 0 | 0 |
| bsee_production_lookup | 5 | total.water_bbl | 2385273 | 2385273 | 0 | 0 |
| cash_flow_value | 1 | npv | 0.142857142857 | 0.142857142857 | 0 | 0 |
| cash_flow_value | 1 | irr_per_period | 0.2 | 0.2 | 0 | 0 |
| cash_flow_value | 1 | irr_annual | 0.2 | 0.2 | 0 | 0 |
| cash_flow_value | 1 | payback_periods | 1 | 1 | 0 | 0 |
| cash_flow_value | 2 | npv | 0.0676703717201 | 0.0676703717201 | 0 | 0 |
| cash_flow_value | 2 | irr_per_period | 0.144714242553 | 0.144714242553 | 0 | 0 |
| cash_flow_value | 2 | irr_annual | 0.144714242553 | 0.144714242553 | 0 | 0 |
| cash_flow_value | 2 | payback_periods | 3 | 3 | 0 | 0 |
| cash_flow_value | 3 | npv | 0.0103629710818 | 0.0103629710818 | 2.22045e-16 | 2.14267e-12 |
| cash_flow_value | 3 | irr_per_period | 0.0081648460519 | 0.0081648460519 | 0 | 0 |
| cash_flow_value | 3 | irr_annual | 0.1025 | 0.1025 | -6.66134e-16 | -6.49887e-13 |
| cash_flow_value | 3 | payback_periods | 6 | 6 | 0 | 0 |
| cash_flow_value | 4 | npv | 0.15 | 0.15 | 0 | 0 |
| cash_flow_value | 4 | irr_per_period | 0.0117149169199 | 0.0117149169199 | -2.22045e-16 | -1.8954e-12 |
| cash_flow_value | 4 | irr_annual | 0.15 | 0.15 | -1.55431e-15 | -1.03621e-12 |
| cash_flow_value | 4 | payback_periods | 12 | 12 | 0 | 0 |
| cash_flow_value | 5 | npv | 10999 | 10999 | 0 | 0 |
| cash_flow_value | 5 | irr_per_period | 0.0488088481702 | 0.0488088481702 | 0 | 0 |
| cash_flow_value | 5 | irr_annual | 0.0488088481702 | 0.0488088481702 | 0 | 0 |
| cash_flow_value | 5 | payback_periods | 2 | 2 | 0 | 0 |
| casing_kick_tolerance | 1 | shoe_margin_psi | 832 | 832 | 0 | 0 |
| casing_kick_tolerance | 1 | influx_height_ft | 1200 | 1200 | 0 | 0 |
| casing_kick_tolerance | 1 | kick_tolerance_bbl | 145.786801944 | 145.788809015 | 0.00200707 | 0.00137672 |
| casing_kick_tolerance | 2 | shoe_margin_psi | 832 | 832 | 0 | 0 |
| casing_kick_tolerance | 2 | influx_height_ft | 600 | 600 | 0 | 0 |
| casing_kick_tolerance | 2 | kick_tolerance_bbl | 72.8934009721 | 72.8944045075 | 0.00100354 | 0.00137672 |
| casing_kick_tolerance | 3 | shoe_margin_psi | 832 | 832 | 0 | 0 |
| casing_kick_tolerance | 3 | influx_height_ft | 0 | 0 | 0 | not established |
| casing_kick_tolerance | 3 | kick_tolerance_bbl | 0 | 0 | 0 | not established |
| casing_kick_tolerance | 4 | shoe_margin_psi | 832 | 832 | 0 | 0 |
| casing_kick_tolerance | 4 | influx_height_ft | 0 | 0 | 0 | not established |
| casing_kick_tolerance | 4 | kick_tolerance_bbl | 0 | 0 | 0 | not established |
| casing_kick_tolerance | 5 | shoe_margin_psi | 832 | 832 | 0 | 0 |
| casing_kick_tolerance | 5 | influx_height_ft | 1600 | 1600 | 0 | 0 |
| casing_kick_tolerance | 5 | kick_tolerance_bbl | 194.382402592 | 194.385078687 | 0.00267609 | 0.00137672 |
| cathodic_protection_anode_design | 1 | number_of_anodes | 35 | 35 | 0 | 0 |
| cathodic_protection_anode_design | 1 | required_total_net_anode_mass_kg | 1095 | 1095 | 0 | 0 |
| cathodic_protection_anode_design | 1 | one_anode.initial_resistance_ohm | 0.0538266256577 | 0.053827 | 3.74342e-07 | 0.000695459 |
| cathodic_protection_anode_design | 1 | one_anode.final_resistance_ohm | 0.0719229931686 | 0.071923 | 6.83139e-09 | 9.49821e-06 |
| cathodic_protection_anode_design | 2 | number_of_anodes | 44 | 44 | 0 | 0 |
| cathodic_protection_anode_design | 2 | required_total_net_anode_mass_kg | 4380 | 4380 | 0 | 0 |
| cathodic_protection_anode_design | 2 | one_anode.initial_resistance_ohm | 0.0672832820721 | 0.067283 | -2.82072e-07 | -0.000419231 |
| cathodic_protection_anode_design | 2 | one_anode.final_resistance_ohm | 0.0899037414608 | 0.089904 | 2.58539e-07 | 0.000287573 |
| cathodic_protection_anode_design | 3 | number_of_anodes | 52 | 52 | 0 | 0 |
| cathodic_protection_anode_design | 3 | required_total_net_anode_mass_kg | 7665 | 7665 | 0 | 0 |
| cathodic_protection_anode_design | 3 | one_anode.initial_resistance_ohm | 0.0807399384865 | 0.08074 | 6.15135e-08 | 7.61872e-05 |
| cathodic_protection_anode_design | 3 | one_anode.final_resistance_ohm | 0.107884489753 | 0.107884 | -4.89753e-07 | -0.00045396 |
| cathodic_protection_anode_design | 4 | number_of_anodes | 70 | 70 | 0 | 0 |
| cathodic_protection_anode_design | 4 | required_total_net_anode_mass_kg | 2190 | 2190 | 0 | 0 |
| cathodic_protection_anode_design | 4 | one_anode.initial_resistance_ohm | 0.107653251315 | 0.107653 | -2.51315e-07 | -0.000233449 |
| cathodic_protection_anode_design | 4 | one_anode.final_resistance_ohm | 0.143845986337 | 0.143846 | 1.36628e-08 | 9.49821e-06 |
| cathodic_protection_anode_design | 5 | number_of_anodes | 173 | 173 | 0 | 0 |
| cathodic_protection_anode_design | 5 | required_total_net_anode_mass_kg | 438 | 438 | 0 | 0 |
| cathodic_protection_anode_design | 5 | one_anode.initial_resistance_ohm | 0.269133128288 | 0.269133 | -1.28288e-07 | -4.76673e-05 |
| cathodic_protection_anode_design | 5 | one_anode.final_resistance_ohm | 0.359614965843 | 0.359615 | 3.4157e-08 | 9.49821e-06 |
| code_values_needed | 1 | Reference plate thickness (mm) | 25 | 25 | 0 | 0 |
| code_values_needed | 2 | Anode capacity (Ah/kg) | 2000 | 2000 | 0 | 0 |
| code_values_needed | 3 | Safety class factor | 1.046 | 1.046 | 0 | 0 |
| code_values_needed | 4 | Safety class factor | 1.138 | 1.138 | 0 | 0 |
| code_values_needed | 5 | Safety class factor | 1.308 | 1.308 | 0 | 0 |
| corrosion_capacity | 1 | intact_pressure_psi | 3794.87179487 | 3794.87179487 | 0 | 0 |
| corrosion_capacity | 1 | Q | 1.72742583054 | 1.72742583054 | 0 | 0 |
| corrosion_capacity | 1 | capacity_pressure_psi | 3794.87179487 | 3794.87179487 | 0 | 0 |
| corrosion_capacity | 2 | intact_pressure_psi | 3794.87179487 | 3794.87179487 | 0 | 0 |
| corrosion_capacity | 2 | Q | 1.06018866246 | 1.06018866246 | 0 | 0 |
| corrosion_capacity | 2 | capacity_pressure_psi | 3741.76524569 | 3741.76524569 | 0 | 0 |
| corrosion_capacity | 3 | intact_pressure_psi | 3641.02564103 | 3641.02564103 | 0 | 0 |
| corrosion_capacity | 3 | Q | 1.58713578499 | 1.58713578499 | 0 | 0 |
| corrosion_capacity | 3 | capacity_pressure_psi | 2657.81062896 | 2657.81062896 | 0 | 0 |
| corrosion_capacity | 4 | intact_pressure_psi | 3794.87179487 | 3794.87179487 | 0 | 0 |
| corrosion_capacity | 4 | Q | 3.32325141992 | 3.32325141992 | -8.88178e-16 | -2.67262e-14 |
| corrosion_capacity | 4 | capacity_pressure_psi | 999.608123167 | 999.608123167 | 0 | 0 |
| corrosion_capacity | 5 | intact_pressure_psi | 3794.87179487 | 3794.87179487 | 0 | 0 |
| corrosion_capacity | 5 | Q | 7.11336769751 | 7.11336769751 | 0 | 0 |
| corrosion_capacity | 5 | capacity_pressure_psi | 646.480928764 | 646.480928764 | 0 | 0 |
| cost_escalation_factor | 1 | factor | 1.70418036059 | 1.70418036059 | 0 | 0 |
| cost_escalation_factor | 2 | factor | 0.586792350812 | 0.586792350812 | 0 | 0 |
| cost_escalation_factor | 3 | factor | 1 | 1 | 0 | 0 |
| cost_escalation_factor | 4 | factor | 1.0120621683 | 1.0120621683 | 0 | 0 |
| cost_escalation_factor | 5 | factor | 2.34444504045 | 2.34444504045 | 0 | 0 |
| cost_scope_crosscheck | 1 | quantity_checks.0.range.p10 | 1 | 1 | 0 | 0 |
| cost_scope_crosscheck | 1 | quantity_checks.0.range.p50 | 3 | 3 | 0 | 0 |
| cost_scope_crosscheck | 1 | quantity_checks.0.range.p90 | 10 | 10 | 0 | 0 |
| cost_scope_crosscheck | 1 | quantity_checks.0.position.row_positions.above | 40 | 40 | 0 | 0 |
| cost_scope_crosscheck | 2 | quantity_checks.0.range.p10 | 3.8 | 3.8 | 0 | 0 |
| cost_scope_crosscheck | 2 | quantity_checks.0.range.p50 | 6 | 6 | 0 | 0 |
| cost_scope_crosscheck | 2 | quantity_checks.0.range.p90 | 20.6 | 20.6 | 0 | 0 |
| cost_scope_crosscheck | 2 | quantity_checks.0.position.row_positions.above | 10 | 10 | 0 | 0 |
| cost_scope_crosscheck | 3 | quantity_checks.0.range.p10 | 5.2 | 5.2 | 0 | 0 |
| cost_scope_crosscheck | 3 | quantity_checks.0.range.p50 | 14 | 14 | 0 | 0 |
| cost_scope_crosscheck | 3 | quantity_checks.0.range.p90 | 19.8 | 19.8 | 0 | 0 |
| cost_scope_crosscheck | 3 | quantity_checks.0.position.row_positions.above | 1 | 1 | 0 | 0 |
| cost_scope_crosscheck | 4 | quantity_checks.0.range.p10 | 2.6 | 2.6 | 0 | 0 |
| cost_scope_crosscheck | 4 | quantity_checks.0.range.p50 | 5 | 5 | 0 | 0 |
| cost_scope_crosscheck | 4 | quantity_checks.0.range.p90 | 27.4 | 27.4 | 0 | 0 |
| cost_scope_crosscheck | 4 | quantity_checks.0.position.row_positions.above | 1 | 1 | 0 | 0 |
| cost_scope_crosscheck | 5 | quantity_checks.0.range.p10 | 1 | 1 | 0 | 0 |
| cost_scope_crosscheck | 5 | quantity_checks.0.range.p50 | 3 | 3 | 0 | 0 |
| cost_scope_crosscheck | 5 | quantity_checks.0.range.p90 | 10 | 10 | 0 | 0 |
| cost_scope_crosscheck | 5 | quantity_checks.0.position.row_positions.above | 70 | 70 | 0 | 0 |
| current_drag | 1 | drag_n_per_m | 1996.8 | 1996.8 | 0 | 0 |
| current_drag | 1 | drag_coefficient | 0.65 | 0.65 | 0 | 0 |
| current_drag | 1 | reynolds_number | 2500000 | 2500000 | 0 | 0 |
| current_drag | 2 | drag_n_per_m | 1996.8 | 1996.8 | 0 | 0 |
| current_drag | 2 | drag_coefficient | 0.65 | 0.65 | 0 | 0 |
| current_drag | 2 | reynolds_number | 2500000 | 2500000 | 0 | 0 |
| current_drag | 3 | drag_n_per_m | 2611.2 | 2611.2 | 0 | 0 |
| current_drag | 3 | drag_coefficient | 0.85 | 0.85 | 0 | 0 |
| current_drag | 3 | reynolds_number | 2500000 | 2500000 | 0 | 0 |
| current_drag | 4 | drag_n_per_m | 3225.6 | 3225.6 | 0 | 0 |
| current_drag | 4 | drag_coefficient | 1.05 | 1.05 | 0 | 0 |
| current_drag | 4 | reynolds_number | 2500000 | 2500000 | 0 | 0 |
| current_drag | 5 | drag_n_per_m | 3225.6 | 3225.6 | 0 | 0 |
| current_drag | 5 | drag_coefficient | 1.05 | 1.05 | 0 | 0 |
| current_drag | 5 | reynolds_number | 2500000 | 2500000 | 0 | 0 |
| decline_and_eur | 1 | initial_rate_qi_bopd | 521.189206885 | 521.189206885 | -4.54747e-13 | -8.72519e-14 |
| decline_and_eur | 1 | nominal_decline_di_per_year | 0.489465759921 | 0.489465759921 | -1.66533e-16 | -3.40235e-14 |
| decline_and_eur | 1 | produced_in_history_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 1 | remaining_bbl | 62173.8947759 | 62173.8947759 | -4.36557e-11 | -7.02156e-14 |
| decline_and_eur | 1 | eur_bbl | 172875.894776 | 172875.894776 | -2.91038e-11 | -1.68351e-14 |
| decline_and_eur | 2 | initial_rate_qi_bopd | 524.710415031 | 524.710415031 | 0 | 0 |
| decline_and_eur | 2 | nominal_decline_di_per_year | 0.570315825014 | 0.570315825014 | 2.22045e-16 | 3.89336e-14 |
| decline_and_eur | 2 | produced_in_history_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 2 | remaining_bbl | 83027.2618236 | 83027.2618236 | -1.45519e-11 | -1.75267e-14 |
| decline_and_eur | 2 | eur_bbl | 193729.261824 | 193729.261824 | 0 | 0 |
| decline_and_eur | 3 | initial_rate_qi_bopd | 521.189206885 | 521.189206885 | -4.54747e-13 | -8.72519e-14 |
| decline_and_eur | 3 | nominal_decline_di_per_year | 0.489465759921 | 0.489465759921 | -1.66533e-16 | -3.40235e-14 |
| decline_and_eur | 3 | produced_in_history_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 3 | remaining_bbl | 110850.685187 | 110850.685187 | -5.82077e-11 | -5.251e-14 |
| decline_and_eur | 3 | eur_bbl | 221552.685187 | 221552.685187 | -5.82077e-11 | -2.62726e-14 |
| decline_and_eur | 4 | initial_rate_qi_bopd | 524.710415031 | 524.710415031 | 0 | 0 |
| decline_and_eur | 4 | nominal_decline_di_per_year | 0.570315825014 | 0.570315825014 | 2.22045e-16 | 3.89336e-14 |
| decline_and_eur | 4 | produced_in_history_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 4 | remaining_bbl | 0 | 0 | 0 | not established |
| decline_and_eur | 4 | eur_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 5 | initial_rate_qi_bopd | 524.710415031 | 524.710415031 | 0 | 0 |
| decline_and_eur | 5 | nominal_decline_di_per_year | 0.570315825014 | 0.570315825014 | 2.22045e-16 | 3.89336e-14 |
| decline_and_eur | 5 | produced_in_history_bbl | 110702 | 110702 | 0 | 0 |
| decline_and_eur | 5 | remaining_bbl | 11571.3310968 | 11571.3310968 | 0 | 0 |
| decline_and_eur | 5 | eur_bbl | 122273.331097 | 122273.331097 | 0 | 0 |
| jtube_pull_in | 1 | peak_bending_stress_mpa | 26.9571380576 | 26.9571380576 | -3.55271e-15 | -1.31791e-14 |
| jtube_pull_in | 1 | top_tension_kn | 32.4511927169 | 32.4511927169 | 0 | 0 |
| jtube_pull_in | 1 | max_bend_contact_kn_m | 4.05639908961 | 4.05639908961 | 0 | 0 |
| jtube_pull_in | 1 | path_length_m | 12.5663706144 | 12.5663706144 | 0 | 0 |
| jtube_pull_in | 2 | peak_bending_stress_mpa | 26.9571380576 | 26.9571380576 | -3.55271e-15 | -1.31791e-14 |
| jtube_pull_in | 2 | top_tension_kn | 37.9707767389 | 37.9707767389 | 0 | 0 |
| jtube_pull_in | 2 | max_bend_contact_kn_m | 4.74634709236 | 4.74634709236 | 0 | 0 |
| jtube_pull_in | 2 | path_length_m | 12.5663706144 | 12.5663706144 | 0 | 0 |
| jtube_pull_in | 3 | peak_bending_stress_mpa | 26.9571380576 | 26.9571380576 | -3.55271e-15 | -1.31791e-14 |
| jtube_pull_in | 3 | top_tension_kn | 48.0593295385 | 48.0593295385 | 0 | 0 |
| jtube_pull_in | 3 | max_bend_contact_kn_m | 6.00741619231 | 6.00741619231 | 0 | 0 |
| jtube_pull_in | 3 | path_length_m | 12.5663706144 | 12.5663706144 | 0 | 0 |
| jtube_pull_in | 4 | peak_bending_stress_mpa | 26.9571380576 | 26.9571380576 | -3.55271e-15 | -1.31791e-14 |
| jtube_pull_in | 4 | top_tension_kn | 71.1745536085 | 71.1745536085 | 0 | 0 |
| jtube_pull_in | 4 | max_bend_contact_kn_m | 8.89681920107 | 8.89681920107 | 0 | 0 |
| jtube_pull_in | 4 | path_length_m | 12.5663706144 | 12.5663706144 | 0 | 0 |
| jtube_pull_in | 5 | peak_bending_stress_mpa | 26.9571380576 | 26.9571380576 | -3.55271e-15 | -1.31791e-14 |
| jtube_pull_in | 5 | top_tension_kn | 30 | 30 | 0 | 0 |
| jtube_pull_in | 5 | max_bend_contact_kn_m | 3.75 | 3.75 | 0 | 0 |
| jtube_pull_in | 5 | path_length_m | 12.5663706144 | 12.5663706144 | 0 | 0 |
| mooring_catenary | 1 | arc_length_m | 40 | 40 | -7.10543e-15 | -1.77636e-14 |
| mooring_catenary | 1 | fairlead_tension_kn | 105.656933516 | 105.656933516 | 0 | 0 |
| mooring_catenary | 1 | grounded_length_m | 210 | 210 | 0 | 0 |
| mooring_catenary | 1 | horizontal_distance_m | 39.0035319771 | 39.0035319771 | -7.10543e-15 | -1.82174e-14 |
| mooring_catenary | 1 | fairlead_angle_deg | 21.8014094864 | 21.8014094864 | -3.55271e-15 | -1.62958e-14 |
| mooring_catenary | 2 | arc_length_m | 75 | 75 | 0 | 0 |
| mooring_catenary | 2 | fairlead_tension_kn | 122.625 | 122.625 | 0 | 0 |
| mooring_catenary | 2 | grounded_length_m | 15 | 15 | 0 | 0 |
| mooring_catenary | 2 | horizontal_distance_m | 69.314718056 | 69.314718056 | 0 | 0 |
| mooring_catenary | 2 | fairlead_angle_deg | 36.8698976458 | 36.8698976458 | 7.10543e-15 | 1.92716e-14 |
| mooring_catenary | 3 | arc_length_m | 120 | 120 | -1.42109e-14 | -1.18424e-14 |
| mooring_catenary | 3 | fairlead_tension_kn | 153.237098641 | 153.237098641 | 0 | 0 |
| mooring_catenary | 3 | grounded_length_m | 0 | 1.42108547152e-14 | 1.42109e-14 | not established |
| mooring_catenary | 3 | horizontal_distance_m | 101.597313418 | 101.597313418 | 0 | 0 |
| mooring_catenary | 3 | fairlead_angle_deg | 50.1944289077 | 50.1944289077 | 0 | 0 |
| mooring_catenary | 4 | arc_length_m | 240 | 240 | 0 | 0 |
| mooring_catenary | 4 | fairlead_tension_kn | 255.06 | 255.06 | 0 | 0 |
| mooring_catenary | 4 | grounded_length_m | 60 | 60 | 0 | 0 |
| mooring_catenary | 4 | horizontal_distance_m | 160.943791243 | 160.943791243 | 0 | 0 |
| mooring_catenary | 4 | fairlead_angle_deg | 67.380135052 | 67.380135052 | 1.42109e-14 | 2.10906e-14 |
| mooring_catenary | 5 | arc_length_m | 400 | 400 | 5.68434e-14 | 1.42109e-14 |
| mooring_catenary | 5 | fairlead_tension_kn | 404.476661873 | 404.476661873 | 5.68434e-14 | 1.40536e-14 |
| mooring_catenary | 5 | grounded_length_m | 49600 | 49600 | 0 | 0 |
| mooring_catenary | 5 | horizontal_distance_m | 209.471254726 | 209.471254726 | 0 | 0 |
| mooring_catenary | 5 | fairlead_angle_deg | 75.9637565321 | 75.9637565321 | 0 | 0 |
| morison_pipe_loads | 1 | drag_n_per_m | 1228.8 | 1228.8 | 0 | 0 |
| morison_pipe_loads | 1 | inertia_n_per_m | 402.123859659 | 402.123859659 | 0 | 0 |
| morison_pipe_loads | 1 | lift_n_per_m | 409.6 | 409.6 | 0 | 0 |
| morison_pipe_loads | 1 | total_horizontal_n_per_m | 1630.92385966 | 1630.92385966 | 0 | 0 |
| morison_pipe_loads | 2 | drag_n_per_m | -307.2 | -307.2 | 0 | 0 |
| morison_pipe_loads | 2 | inertia_n_per_m | 804.247719319 | 804.247719319 | 0 | 0 |
| morison_pipe_loads | 2 | lift_n_per_m | 102.4 | 102.4 | 0 | 0 |
| morison_pipe_loads | 2 | total_horizontal_n_per_m | 497.047719319 | 497.047719319 | 0 | 0 |
| morison_pipe_loads | 3 | drag_n_per_m | 0 | 0 | 0 | not established |
| morison_pipe_loads | 3 | inertia_n_per_m | -1206.37157898 | -1206.37157898 | 0 | 0 |
| morison_pipe_loads | 3 | lift_n_per_m | 0 | 0 | 0 | not established |
| morison_pipe_loads | 3 | total_horizontal_n_per_m | -1206.37157898 | -1206.37157898 | 0 | 0 |
| morison_pipe_loads | 4 | drag_n_per_m | 2764.8 | 2764.8 | 0 | 0 |
| morison_pipe_loads | 4 | inertia_n_per_m | -1608.49543864 | -1608.49543864 | 0 | 0 |
| morison_pipe_loads | 4 | lift_n_per_m | 921.6 | 921.6 | 0 | 0 |
| morison_pipe_loads | 4 | total_horizontal_n_per_m | 1156.30456136 | 1156.30456136 | 0 | 0 |
| morison_pipe_loads | 5 | drag_n_per_m | -122880 | -122880 | 0 | 0 |
| morison_pipe_loads | 5 | inertia_n_per_m | 0 | 0 | 0 | not established |
| morison_pipe_loads | 5 | lift_n_per_m | 40960 | 40960 | 0 | 0 |
| morison_pipe_loads | 5 | total_horizontal_n_per_m | -122880 | -122880 | 0 | 0 |
| mudmat_bearing_capacity | 1 | vertical_capacity_kn | 1255.70032423 | 1255.70032423 | 0 | 0 |
| mudmat_bearing_capacity | 1 | sliding_capacity_kn | 230.4 | 230.4 | 0 | 0 |
| mudmat_bearing_capacity | 1 | bearing_utilisation | 0.0796368353742 | 0.0796368353742 | 0 | 0 |
| mudmat_bearing_capacity | 2 | vertical_capacity_kn | 1252.49197041 | 1252.49197041 | 0 | 0 |
| mudmat_bearing_capacity | 2 | sliding_capacity_kn | 224 | 224 | 0 | 0 |
| mudmat_bearing_capacity | 2 | bearing_utilisation | 0.0798408312086 | 0.0798408312086 | 0 | 0 |
| mudmat_bearing_capacity | 3 | vertical_capacity_kn | 5676.31828956 | 5676.31828956 | 0 | 0 |
| mudmat_bearing_capacity | 3 | sliding_capacity_kn | 960 | 960 | 0 | 0 |
| mudmat_bearing_capacity | 3 | bearing_utilisation | 0.0176170529732 | 0.0176170529732 | 0 | 0 |
| mudmat_bearing_capacity | 4 | vertical_capacity_kn | 7095.39786195 | 7095.39786195 | 0 | 0 |
| mudmat_bearing_capacity | 4 | sliding_capacity_kn | 1200 | 1200 | 0 | 0 |
| mudmat_bearing_capacity | 4 | bearing_utilisation | 0.0140936423786 | 0.0140936423786 | 0 | 0 |
| mudmat_bearing_capacity | 5 | vertical_capacity_kn | 20.6177865409 | 20.6177865409 | 0 | 0 |
| mudmat_bearing_capacity | 5 | sliding_capacity_kn | 4 | 4 | 0 | 0 |
| mudmat_bearing_capacity | 5 | bearing_utilisation | 4.85018116769 | 4.85018116769 | 0 | 0 |
| ovality_collapse | 1 | collapse_pressure_mpa | 50 | 50 | -2.84217e-14 | -5.68434e-14 |
| ovality_collapse | 1 | elastic_collapse_pressure_mpa | 111.070570055 | 111.070570055 | 0 | 0 |
| ovality_collapse | 1 | plastic_collapse_pressure_mpa | 50 | 50 | 0 | 0 |
| ovality_collapse | 2 | collapse_pressure_mpa | 28.2044155999 | 28.2044155999 | -2.13163e-14 | -7.55778e-14 |
| ovality_collapse | 2 | elastic_collapse_pressure_mpa | 32.9097985348 | 32.9097985348 | -7.10543e-15 | -2.15906e-14 |
| ovality_collapse | 2 | plastic_collapse_pressure_mpa | 33.3333333333 | 33.3333333333 | 0 | 0 |
| ovality_collapse | 3 | collapse_pressure_mpa | 13.43622051 | 13.43622051 | 0 | 0 |
| ovality_collapse | 3 | elastic_collapse_pressure_mpa | 16.8498168498 | 16.8498168498 | 0 | 0 |
| ovality_collapse | 3 | plastic_collapse_pressure_mpa | 26.6666666667 | 26.6666666667 | 0 | 0 |
| ovality_collapse | 4 | collapse_pressure_mpa | 4.10207843933 | 4.10207843933 | -5.32907e-15 | -1.29911e-13 |
| ovality_collapse | 4 | elastic_collapse_pressure_mpa | 6.14060380824 | 6.14060380824 | -1.77636e-15 | -2.8928e-14 |
| ovality_collapse | 4 | plastic_collapse_pressure_mpa | 19.0476190476 | 19.0476190476 | 0 | 0 |
| ovality_collapse | 5 | collapse_pressure_mpa | 5.68647145958 | 5.68647145958 | -1.5099e-14 | -2.65526e-13 |
| ovality_collapse | 5 | elastic_collapse_pressure_mpa | 10.6109633806 | 10.6109633806 | -1.77636e-15 | -1.67408e-14 |
| ovality_collapse | 5 | plastic_collapse_pressure_mpa | 22.8571428571 | 22.8571428571 | 0 | 0 |
| pile_axial_capacity_clay | 1 | alpha | 1 | 1 | 0 | 0 |
| pile_axial_capacity_clay | 1 | shaft_friction_kn | 565.486677646 | 565.486677646 | 0 | 0 |
| pile_axial_capacity_clay | 1 | end_bearing_kn | 152.681402964 | 152.681402964 | 2.84217e-14 | 1.8615e-14 |
| pile_axial_capacity_clay | 1 | total_capacity_kn | 718.168080611 | 718.168080611 | 0 | 0 |
| pile_axial_capacity_clay | 2 | alpha | 0.790569415042 | 0.790569415042 | -1.11022e-16 | -1.40433e-14 |
| pile_axial_capacity_clay | 2 | shaft_friction_kn | 3099.59153893 | 3099.59153893 | -9.09495e-13 | -2.93424e-14 |
| pile_axial_capacity_clay | 2 | end_bearing_kn | 407.150407905 | 407.150407905 | 5.68434e-14 | 1.39613e-14 |
| pile_axial_capacity_clay | 2 | total_capacity_kn | 3506.74194683 | 3506.74194683 | -4.54747e-13 | -1.29678e-14 |
| pile_axial_capacity_clay | 3 | alpha | 0.5 | 0.5 | 0 | 0 |
| pile_axial_capacity_clay | 3 | shaft_friction_kn | 6031.85789489 | 6031.85789489 | 0 | 0 |
| pile_axial_capacity_clay | 3 | end_bearing_kn | 814.30081581 | 814.30081581 | 1.13687e-13 | 1.39613e-14 |
| pile_axial_capacity_clay | 3 | total_capacity_kn | 6846.1587107 | 6846.1587107 | 9.09495e-13 | 1.32847e-14 |
| pile_axial_capacity_clay | 4 | alpha | 0.420448207627 | 0.420448207627 | -5.55112e-17 | -1.32029e-14 |
| pile_axial_capacity_clay | 4 | shaft_friction_kn | 9510.31440213 | 9510.31440213 | -1.81899e-12 | -1.91265e-14 |
| pile_axial_capacity_clay | 4 | end_bearing_kn | 1017.87601976 | 1017.87601976 | 1.13687e-13 | 1.1169e-14 |
| pile_axial_capacity_clay | 4 | total_capacity_kn | 10528.1904219 | 10528.1904219 | -1.81899e-12 | -1.72773e-14 |
| pile_axial_capacity_clay | 5 | alpha | 0.353553390593 | 0.353553390593 | 0 | 0 |
| pile_axial_capacity_clay | 5 | shaft_friction_kn | 15994.3785774 | 15994.3785774 | 1.81899e-12 | 1.13727e-14 |
| pile_axial_capacity_clay | 5 | end_bearing_kn | 1221.45122372 | 1221.45122372 | 2.27374e-13 | 1.8615e-14 |
| pile_axial_capacity_clay | 5 | total_capacity_kn | 17215.8298011 | 17215.8298011 | 0 | 0 |
| pipe_bending_external_pressure | 1 | pure_bending_buckling_strain_percent | 3.33333333333 | 3.33333333333 | 0 | 0 |
| pipe_bending_external_pressure | 1 | utilisation | 0.314839958754 | 0.314839958754 | 0 | 0 |
| pipe_bending_external_pressure | 2 | pure_bending_buckling_strain_percent | 2.08333333333 | 2.08333333333 | -4.44089e-16 | -2.13163e-14 |
| pipe_bending_external_pressure | 2 | utilisation | 0.680401462188 | 0.680401462188 | 0 | 0 |
| pipe_bending_external_pressure | 3 | pure_bending_buckling_strain_percent | 1.85185185185 | 1.85185185185 | -2.22045e-16 | -1.19904e-14 |
| pipe_bending_external_pressure | 3 | utilisation | 1.67372371167 | 1.67372371167 | 0 | 0 |
| pipe_bending_external_pressure | 4 | pure_bending_buckling_strain_percent | 1.38888888889 | 1.38888888889 | 0 | 0 |
| pipe_bending_external_pressure | 4 | utilisation | 0.873549821162 | 0.873549821162 | 0 | 0 |
| pipe_bending_external_pressure | 5 | pure_bending_buckling_strain_percent | 1 | 1 | 0 | 0 |
| pipe_bending_external_pressure | 5 | utilisation | 2.43570221179 | 2.43570221179 | 0 | 0 |
| pipe_burst | 1 | burst_pressure_mpa | 75.4811245127 | 75.4811245127 | 0 | 0 |
| pipe_burst | 1 | allowable_pressure_mpa | 54.3464096491 | 54.3464096491 | 0 | 0 |
| pipe_burst | 1 | utilisation | 0.772820141591 | 0.772820141591 | 0 | 0 |
| pipe_burst | 2 | burst_pressure_mpa | 55.2 | 55.2 | 1.42109e-14 | 2.57443e-14 |
| pipe_burst | 2 | allowable_pressure_mpa | 44.712 | 44.712 | 7.10543e-15 | 1.58915e-14 |
| pipe_burst | 2 | utilisation | 0.872249060655 | 0.872249060655 | -2.22045e-16 | -2.54566e-14 |
| pipe_burst | 3 | burst_pressure_mpa | 34.5 | 34.5 | 0 | 0 |
| pipe_burst | 3 | allowable_pressure_mpa | 31.05 | 31.05 | 0 | 0 |
| pipe_burst | 3 | utilisation | 0.805152979066 | 0.805152979066 | 0 | 0 |
| pipe_burst | 4 | burst_pressure_mpa | 21.2307692308 | 21.2307692308 | 3.55271e-15 | 1.67338e-14 |
| pipe_burst | 4 | allowable_pressure_mpa | 15.2861538462 | 15.2861538462 | 3.55271e-15 | 2.32414e-14 |
| pipe_burst | 4 | utilisation | 1.04669887279 | 1.04669887279 | -2.22045e-16 | -2.12138e-14 |
| pipe_burst | 5 | burst_pressure_mpa | 59.2437492672 | 59.2437492672 | 4.9738e-14 | 8.39548e-14 |
| pipe_burst | 5 | allowable_pressure_mpa | 42.6554994724 | 42.6554994724 | 3.55271e-14 | 8.32885e-14 |
| pipe_burst | 5 | utilisation | 0 | 0 | 0 | not established |
| pipe_collapse | 1 | collapse_pressure_mpa | 64.6269458532 | 64.6269458532 | 0 | 0 |
| pipe_collapse | 1 | allowable_pressure_mpa | 45.2388620972 | 45.2388620972 | 0 | 0 |
| pipe_collapse | 1 | utilisation | 0.111135089764 | 0.111135089764 | 0 | 0 |
| pipe_collapse | 2 | collapse_pressure_mpa | 25.4674960768 | 25.4674960768 | 0 | 0 |
| pipe_collapse | 2 | allowable_pressure_mpa | 17.8272472538 | 17.8272472538 | 0 | 0 |
| pipe_collapse | 2 | utilisation | 0.902461258936 | 0.902461258936 | 0 | 0 |
| pipe_collapse | 3 | collapse_pressure_mpa | 13.1425021479 | 13.1425021479 | 0 | 0 |
| pipe_collapse | 3 | allowable_pressure_mpa | 9.19975150351 | 9.19975150351 | 0 | 0 |
| pipe_collapse | 3 | utilisation | 2.62317954901 | 2.62317954901 | 0 | 0 |
| pipe_collapse | 4 | collapse_pressure_mpa | 3.5489016638 | 3.5489016638 | 0 | 0 |
| pipe_collapse | 4 | allowable_pressure_mpa | 2.48423116466 | 2.48423116466 | 0 | 0 |
| pipe_collapse | 4 | utilisation | 0.607144585196 | 0.607144585196 | 0 | 0 |
| pipe_collapse | 5 | collapse_pressure_mpa | 32.7172151441 | 32.7172151441 | 0 | 0 |
| pipe_collapse | 5 | allowable_pressure_mpa | 22.9020506009 | 22.9020506009 | 0 | 0 |
| pipe_collapse | 5 | utilisation | 1.75621828372 | 1.75621828372 | 0 | 0 |
| pipe_combined_loading | 1 | yield_tension_kn | 3538.689965 | 3538.689965 | -4.54747e-13 | -1.28507e-14 |
| pipe_combined_loading | 1 | combined_load_ratio | 0.347941209144 | 0.347941209144 | 0 | 0 |
| pipe_combined_loading | 1 | utilisation | 0.362438759525 | 0.362438759525 | 0 | 0 |
| pipe_combined_loading | 2 | yield_tension_kn | 5468.88449137 | 5468.88449137 | 0 | 0 |
| pipe_combined_loading | 2 | combined_load_ratio | 0.494360480681 | 0.494360480681 | 5.55112e-17 | 1.12289e-14 |
| pipe_combined_loading | 2 | utilisation | 0.514958834043 | 0.514958834043 | 1.11022e-16 | 2.15595e-14 |
| pipe_combined_loading | 3 | yield_tension_kn | 7720.77810546 | 7720.77810546 | 0 | 0 |
| pipe_combined_loading | 3 | combined_load_ratio | 0.656349079162 | 0.656349079162 | 0 | 0 |
| pipe_combined_loading | 3 | utilisation | 0.729276754624 | 0.729276754624 | 0 | 0 |
| pipe_combined_loading | 4 | yield_tension_kn | 9972.67171956 | 9972.67171956 | 0 | 0 |
| pipe_combined_loading | 4 | combined_load_ratio | 0.786231884058 | 0.786231884058 | -1.11022e-16 | -1.41208e-14 |
| pipe_combined_loading | 4 | utilisation | 0.818991545894 | 0.818991545894 | -1.11022e-16 | -1.3556e-14 |
| pipe_combined_loading | 5 | yield_tension_kn | 4503.78722819 | 4503.78722819 | 0 | 0 |
| pipe_combined_loading | 5 | combined_load_ratio | 0.69727672958 | 0.69727672958 | -1.11022e-16 | -1.59223e-14 |
| pipe_combined_loading | 5 | utilisation | 0.774751921755 | 0.774751921755 | -1.11022e-16 | -1.433e-14 |
| pipe_pressure_containment_dnv | 1 | t1_m | 0.014 | 0.014 | 0 | 0 |
| pipe_pressure_containment_dnv | 1 | burst_resistance_mpa | 32.164093753 | 32.164093753 | 0 | 0 |
| pipe_pressure_containment_dnv | 1 | maop_mpa | 23.5999935673 | 23.5999935673 | 0 | 0 |
| pipe_pressure_containment_dnv | 2 | t1_m | 0.012 | 0.012 | 0 | 0 |
| pipe_pressure_containment_dnv | 2 | burst_resistance_mpa | 26.2346306093 | 26.2346306093 | 0 | 0 |
| pipe_pressure_containment_dnv | 2 | maop_mpa | 18.2239353483 | 18.2239353483 | 0 | 0 |
| pipe_pressure_containment_dnv | 3 | t1_m | 0.0124 | 0.0124 | 1.73472e-18 | 1.39897e-14 |
| pipe_pressure_containment_dnv | 3 | burst_resistance_mpa | 27.6613340117 | 27.6613340117 | 3.55271e-15 | 1.28436e-14 |
| pipe_pressure_containment_dnv | 3 | maop_mpa | 16.7176354762 | 16.7176354762 | 0 | 0 |
| pipe_pressure_containment_dnv | 4 | t1_m | 0.0116 | 0.0116 | 0 | 0 |
| pipe_pressure_containment_dnv | 4 | burst_resistance_mpa | 24.7582520665 | 24.7582520665 | 3.55271e-15 | 1.43496e-14 |
| pipe_pressure_containment_dnv | 4 | maop_mpa | 18.1660516847 | 18.1660516847 | 0 | 0 |
| pipe_pressure_containment_dnv | 5 | t1_m | 0.006 | 0.006 | 0 | 0 |
| pipe_pressure_containment_dnv | 5 | burst_resistance_mpa | 13.3359120047 | 13.3359120047 | 0 | 0 |
| pipe_pressure_containment_dnv | 5 | maop_mpa | 9.26381628172 | 9.26381628172 | 0 | 0 |
| pipe_wall_thickness | 1 | codes.0.nominal_thickness_mm | 4.38473767886 | 4.38473767886 | 0 | 0 |
| pipe_wall_thickness | 1 | codes.1.nominal_thickness_mm | 4.75735294118 | 4.75735294118 | 0 | 0 |
| pipe_wall_thickness | 1 | codes.2.nominal_thickness_mm | 3.19047619048 | 3.19047619048 | 0 | 0 |
| pipe_wall_thickness | 1 | codes.3.nominal_thickness_mm | 3.5873015873 | 3.5873015873 | 0 | 0 |
| pipe_wall_thickness | 1 | governing_nominal_thickness_mm | 4.75735294118 | 4.75735294118 | 0 | 0 |
| pipe_wall_thickness | 2 | codes.0.nominal_thickness_mm | 8.32159138002 | 8.32159138002 | 0 | 0 |
| pipe_wall_thickness | 2 | codes.1.nominal_thickness_mm | 9.28229665072 | 9.28229665072 | 0 | 0 |
| pipe_wall_thickness | 2 | codes.2.nominal_thickness_mm | 4.97619047619 | 4.97619047619 | 0 | 0 |
| pipe_wall_thickness | 2 | codes.3.nominal_thickness_mm | 5.96825396825 | 5.96825396825 | 0 | 0 |
| pipe_wall_thickness | 2 | governing_nominal_thickness_mm | 9.28229665072 | 9.28229665072 | 0 | 0 |
| pipe_wall_thickness | 3 | codes.0.nominal_thickness_mm | 18.1342725072 | 18.1342725072 | 0 | 0 |
| pipe_wall_thickness | 3 | codes.1.nominal_thickness_mm | 20.5227963526 | 20.5227963526 | 0 | 0 |
| pipe_wall_thickness | 3 | codes.2.nominal_thickness_mm | 9.14285714286 | 9.14285714286 | 0 | 0 |
| pipe_wall_thickness | 3 | codes.3.nominal_thickness_mm | 11.5238095238 | 11.5238095238 | 0 | 0 |
| pipe_wall_thickness | 3 | governing_nominal_thickness_mm | 20.5227963526 | 20.5227963526 | 0 | 0 |
| pipe_wall_thickness | 4 | codes.0.nominal_thickness_mm | 28.8898717382 | 28.8898717382 | 0 | 0 |
| pipe_wall_thickness | 4 | codes.1.nominal_thickness_mm | 32.7789046653 | 32.7789046653 | 0 | 0 |
| pipe_wall_thickness | 4 | codes.2.nominal_thickness_mm | 13.9047619048 | 13.9047619048 | 0 | 0 |
| pipe_wall_thickness | 4 | codes.3.nominal_thickness_mm | 17.873015873 | 17.873015873 | 0 | 0 |
| pipe_wall_thickness | 4 | governing_nominal_thickness_mm | 32.7789046653 | 32.7789046653 | 0 | 0 |
| pipe_wall_thickness | 5 | codes.0.nominal_thickness_mm | 41.0655911696 | 41.0655911696 | 0 | 0 |
| pipe_wall_thickness | 5 | codes.1.nominal_thickness_mm | 46.5889212828 | 46.5889212828 | 0 | 0 |
| pipe_wall_thickness | 5 | codes.2.nominal_thickness_mm | 16.2857142857 | 16.2857142857 | 0 | 0 |
| pipe_wall_thickness | 5 | codes.3.nominal_thickness_mm | 21.0476190476 | 21.0476190476 | 0 | 0 |
| pipe_wall_thickness | 5 | governing_nominal_thickness_mm | 46.5889212828 | 46.5889212828 | 0 | 0 |
| propagating_buckle | 1 | propagating_buckle_pressure_mpa | 12.3703866635 | 12.3703866635 | 1.77636e-15 | 1.43598e-14 |
| propagating_buckle | 1 | transition_water_depth_m | 1260.99762115 | 1260.99762115 | 2.27374e-13 | 1.80313e-14 |
| propagating_buckle | 1 | arrestor_water_depth_limit_m | 1008.79809692 | 1008.79809692 | 3.41061e-13 | 3.38086e-14 |
| propagating_buckle | 1 | external_to_arrestor_limit_ratio | 0.495639317249 | 0.495639317249 | -1.66533e-16 | -3.35997e-14 |
| propagating_buckle | 2 | propagating_buckle_pressure_mpa | 7.24101160385 | 7.24101160385 | 1.77636e-15 | 2.45319e-14 |
| propagating_buckle | 2 | transition_water_depth_m | 723.652495838 | 723.652495838 | 2.27374e-13 | 3.14203e-14 |
| propagating_buckle | 2 | arrestor_water_depth_limit_m | 578.92199667 | 578.92199667 | 2.27374e-13 | 3.92754e-14 |
| propagating_buckle | 2 | external_to_arrestor_limit_ratio | 0.863674213237 | 0.863674213237 | -4.44089e-16 | -5.14186e-14 |
| propagating_buckle | 3 | propagating_buckle_pressure_mpa | 4.23852952001 | 4.23852952001 | 8.88178e-16 | 2.09549e-14 |
| propagating_buckle | 3 | transition_water_depth_m | 421.524031726 | 421.524031726 | 5.68434e-14 | 1.34852e-14 |
| propagating_buckle | 3 | arrestor_water_depth_limit_m | 337.21922538 | 337.21922538 | 0 | 0 |
| propagating_buckle | 3 | external_to_arrestor_limit_ratio | 1.48271498885 | 1.48271498885 | -4.44089e-16 | -2.99511e-14 |
| propagating_buckle | 4 | propagating_buckle_pressure_mpa | 1.89020073019 | 1.89020073019 | 0 | 0 |
| propagating_buckle | 4 | transition_water_depth_m | 185.270204088 | 185.270204088 | 0 | 0 |
| propagating_buckle | 4 | arrestor_water_depth_limit_m | 148.216163271 | 148.216163271 | 0 | 0 |
| propagating_buckle | 4 | external_to_arrestor_limit_ratio | 3.37345124153 | 3.37345124153 | 0 | 0 |
| propagating_buckle | 5 | propagating_buckle_pressure_mpa | 1.37191515578 | 1.37191515578 | 0 | 0 |
| propagating_buckle | 5 | transition_water_depth_m | 127.13512703 | 127.13512703 | 0 | 0 |
| propagating_buckle | 5 | arrestor_water_depth_limit_m | 101.708101624 | 101.708101624 | 0 | 0 |
| propagating_buckle | 5 | external_to_arrestor_limit_ratio | 4.91602922497 | 4.91602922497 | 0 | 0 |
| scatter_workability | 1 | operability_pct | 37.5 | 37.5 | 0 | 0 |
| scatter_workability | 2 | operability_pct | 75 | 75 | 0 | 0 |
| scatter_workability | 3 | operability_pct | 62.5 | 62.5 | 0 | 0 |
| scatter_workability | 4 | operability_pct | 70 | 70 | 0 | 0 |
| scatter_workability | 5 | operability_pct | 0 | 0 | 0 | not established |
| seabed_pressure | 1 | seabed_pressure_pa | 101325 | 101325 | 0 | 0 |
| seabed_pressure | 1 | seabed_pressure_bar | 1.01325 | 1.01325 | 0 | 0 |
| seabed_pressure | 1 | seabed_pressure_mpa | 0.101325 | 0.101325 | 0 | 0 |
| seabed_pressure | 1 | seabed_pressure_psi | 14.6959487755 | 14.6959487755 | 1.77636e-15 | 1.20874e-14 |
| seabed_pressure | 2 | seabed_pressure_pa | 201877.5 | 201877.5 | 0 | 0 |
| seabed_pressure | 2 | seabed_pressure_bar | 2.018775 | 2.018775 | 0 | 0 |
| seabed_pressure | 2 | seabed_pressure_mpa | 0.2018775 | 0.2018775 | 0 | 0 |
| seabed_pressure | 2 | seabed_pressure_psi | 29.2798558986 | 29.2798558986 | 7.10543e-15 | 2.42673e-14 |
| seabed_pressure | 3 | seabed_pressure_pa | 905745 | 905745 | 0 | 0 |
| seabed_pressure | 3 | seabed_pressure_bar | 9.05745 | 9.05745 | 0 | 0 |
| seabed_pressure | 3 | seabed_pressure_mpa | 0.905745 | 0.905745 | 0 | 0 |
| seabed_pressure | 3 | seabed_pressure_psi | 131.36720576 | 131.36720576 | 2.84217e-14 | 2.16353e-14 |
| seabed_pressure | 4 | seabed_pressure_pa | 35294700 | 35294700 | 0 | 0 |
| seabed_pressure | 4 | seabed_pressure_bar | 352.947 | 352.947 | 0 | 0 |
| seabed_pressure | 4 | seabed_pressure_mpa | 35.2947 | 35.2947 | 0 | 0 |
| seabed_pressure | 4 | seabed_pressure_psi | 5119.06344187 | 5119.06344187 | 9.09495e-13 | 1.77668e-14 |
| seabed_pressure | 5 | seabed_pressure_pa | 120764325 | 120764325 | 0 | 0 |
| seabed_pressure | 5 | seabed_pressure_bar | 1207.64325 | 1207.64325 | 0 | 0 |
| seabed_pressure | 5 | seabed_pressure_mpa | 120.764325 | 120.764325 | 0 | 0 |
| seabed_pressure | 5 | seabed_pressure_psi | 17515.3844965 | 17515.3844965 | 3.63798e-12 | 2.07702e-14 |
| semisub_heave | 1 | stiffness_kn_m | 1005.181625 | 1005.181625 | 0 | 0 |
| semisub_heave | 1 | natural_period_s | 11.1668186363 | 11.1668186363 | 0 | 0 |
| semisub_heave | 1 | rao_table.10.rao_m_m | 1.17186621412 | 1.17186621412 | 0 | 0 |
| semisub_heave | 2 | stiffness_kn_m | 1005.181625 | 1005.181625 | 0 | 0 |
| semisub_heave | 2 | natural_period_s | 11.427557697 | 11.427557697 | 0 | 0 |
| semisub_heave | 2 | rao_table.10.rao_m_m | 1.19269594804 | 1.19269594804 | 4.44089e-16 | 3.72341e-14 |
| semisub_heave | 3 | stiffness_kn_m | 1005.181625 | 1005.181625 | 0 | 0 |
| semisub_heave | 3 | natural_period_s | 12.0139624326 | 12.0139624326 | 0 | 0 |
| semisub_heave | 3 | rao_table.10.rao_m_m | 1.25104210309 | 1.25104210309 | 2.22045e-16 | 1.77488e-14 |
| semisub_heave | 4 | stiffness_kn_m | 1005.181625 | 1005.181625 | 0 | 0 |
| semisub_heave | 4 | natural_period_s | 12.4947095307 | 12.4947095307 | 0 | 0 |
| semisub_heave | 4 | rao_table.10.rao_m_m | 1.31551071402 | 1.31551071402 | 2.22045e-16 | 1.6879e-14 |
| semisub_heave | 5 | stiffness_kn_m | 1005.181625 | 1005.181625 | 0 | 0 |
| semisub_heave | 5 | natural_period_s | 10.9895562914 | 10.9895562914 | 0 | 0 |
| semisub_heave | 5 | rao_table.10.rao_m_m | 1.1591132227 | 1.1591132227 | 2.22045e-16 | 1.91564e-14 |
| semisub_stability | 1 | intact.displacement_t | 14350 | 14350 | 0 | 0 |
| semisub_stability | 1 | intact.kb_m | 4.6 | 4.6 | 8.88178e-16 | 1.93082e-14 |
| semisub_stability | 1 | intact.gm_trans_m | 0.266666666667 | 0.266666666667 | 1.77636e-15 | 6.66134e-13 |
| semisub_stability | 1 | intact.gm_long_m | 6.69523809524 | 6.69523809524 | 1.77636e-15 | 2.65316e-14 |
| semisub_stability | 2 | intact.displacement_t | 11890 | 11890 | 0 | 0 |
| semisub_stability | 2 | intact.kb_m | 6.22413793103 | 6.22413793103 | -8.88178e-16 | -1.42699e-14 |
| semisub_stability | 2 | intact.gm_trans_m | 5.30459770115 | 5.30459770115 | -1.77636e-15 | -3.34871e-14 |
| semisub_stability | 2 | intact.gm_long_m | 13.0632183908 | 13.0632183908 | -1.77636e-15 | -1.35982e-14 |
| semisub_stability | 3 | intact.displacement_t | 16810 | 16810 | 0 | 0 |
| semisub_stability | 3 | intact.kb_m | 6.41463414634 | 6.41463414634 | 0 | 0 |
| semisub_stability | 3 | intact.gm_trans_m | -2.62601626016 | -2.62601626016 | 0 | 0 |
| semisub_stability | 3 | intact.gm_long_m | 2.86178861789 | 2.86178861789 | 0 | 0 |
| semisub_stability | 4 | intact.displacement_t | 9840 | 9840 | 0 | 0 |
| semisub_stability | 4 | intact.kb_m | 4.5 | 4.5 | 0 | 0 |
| semisub_stability | 4 | intact.gm_trans_m | 8.51388888889 | 8.51388888889 | 0 | 0 |
| semisub_stability | 4 | intact.gm_long_m | 17.8888888889 | 17.8888888889 | 0 | 0 |
| semisub_stability | 5 | intact.displacement_t | 12710 | 12710 | 0 | 0 |
| semisub_stability | 5 | intact.kb_m | 3.64516129032 | 3.64516129032 | 0 | 0 |
| semisub_stability | 5 | intact.gm_trans_m | 16.8172043011 | 16.8172043011 | 0 | 0 |
| semisub_stability | 5 | intact.gm_long_m | 24.0752688172 | 24.0752688172 | 0 | 0 |
| slay_strain | 1 | sagbend_strain | 0.00111111111111 | 0.00111111111111 | 0 | 0 |
| slay_strain | 1 | overbend_strain | 0.000555555555556 | 0.000555555555556 | 0 | 0 |
| slay_strain | 1 | sagbend_allowable_strain | 0.0091995884003 | 0.0091995884003 | 0 | 0 |
| slay_strain | 1 | sagbend_utilisation | 0.191152271081 | 0.191152271081 | 0 | 0 |
| slay_strain | 1 | overbend_utilisation | 0.0555555555556 | 0.0555555555556 | 0 | 0 |
| slay_strain | 2 | sagbend_strain | 0.00222222222222 | 0.00222222222222 | 0 | 0 |
| slay_strain | 2 | overbend_strain | 0.00111111111111 | 0.00111111111111 | 0 | 0 |
| slay_strain | 2 | sagbend_allowable_strain | 0.00533093233509 | 0.00533093233509 | 8.67362e-19 | 1.62704e-14 |
| slay_strain | 2 | sagbend_utilisation | 0.689128988713 | 0.689128988713 | 0 | 0 |
| slay_strain | 2 | overbend_utilisation | 0.111111111111 | 0.111111111111 | 0 | 0 |
| slay_strain | 3 | sagbend_strain | 0.00444444444444 | 0.00444444444444 | 0 | 0 |
| slay_strain | 3 | overbend_strain | 0.00222222222222 | 0.00222222222222 | 0 | 0 |
| slay_strain | 3 | sagbend_allowable_strain | 0.01 | 0.01 | 0 | 0 |
| slay_strain | 3 | sagbend_utilisation | 0.444444444444 | 0.444444444444 | 0 | 0 |
| slay_strain | 3 | overbend_utilisation | 0.222222222222 | 0.222222222222 | 0 | 0 |
| slay_strain | 4 | sagbend_strain | 0.00625 | 0.00625 | 0 | 0 |
| slay_strain | 4 | overbend_strain | 0.003125 | 0.003125 | 0 | 0 |
| slay_strain | 4 | sagbend_allowable_strain | 0.00833247583396 | 0.00833247583396 | 0 | 0 |
| slay_strain | 4 | sagbend_utilisation | 0.791752416604 | 0.791752416604 | 0 | 0 |
| slay_strain | 4 | overbend_utilisation | 0.3125 | 0.3125 | 0 | 0 |
| slay_strain | 5 | sagbend_strain | 0.05 | 0.05 | 0 | 0 |
| slay_strain | 5 | overbend_strain | 0.025 | 0.025 | 0 | 0 |
| slay_strain | 5 | sagbend_allowable_strain | 0.00966649516679 | 0.00966649516679 | 1.73472e-18 | 1.79457e-14 |
| slay_strain | 5 | sagbend_utilisation | 5.03335048332 | 5.03335048332 | 0 | 0 |
| slay_strain | 5 | overbend_utilisation | 2.5 | 2.5 | 0 | 0 |
| sling_tension | 1 | tension_per_leg_kn | 124.233141649 | 124.233141649 | 0 | 0 |
| sling_tension | 1 | left_horizontal_force_kn | -32.1539030917 | -32.1539030917 | 0 | 0 |
| sling_tension | 1 | right_horizontal_force_kn | 32.1539030917 | 32.1539030917 | 0 | 0 |
| sling_tension | 1 | vertical_force_per_leg_kn | 120 | 120 | 0 | 0 |
| sling_tension | 2 | tension_per_leg_kn | 138.564064606 | 138.564064606 | 0 | 0 |
| sling_tension | 2 | left_horizontal_force_kn | -69.2820323028 | -69.2820323028 | 1.42109e-14 | 2.05116e-14 |
| sling_tension | 2 | right_horizontal_force_kn | 69.2820323028 | 69.2820323028 | -1.42109e-14 | -2.05116e-14 |
| sling_tension | 2 | vertical_force_per_leg_kn | 120 | 120 | 0 | 0 |
| sling_tension | 3 | tension_per_leg_kn | 169.705627485 | 169.705627485 | 0 | 0 |
| sling_tension | 3 | left_horizontal_force_kn | -120 | -120 | 1.42109e-14 | 1.18424e-14 |
| sling_tension | 3 | right_horizontal_force_kn | 120 | 120 | -1.42109e-14 | -1.18424e-14 |
| sling_tension | 3 | vertical_force_per_leg_kn | 120 | 120 | 0 | 0 |
| sling_tension | 4 | tension_per_leg_kn | 240 | 240 | 0 | 0 |
| sling_tension | 4 | left_horizontal_force_kn | -207.846096908 | -207.846096908 | 0 | 0 |
| sling_tension | 4 | right_horizontal_force_kn | 207.846096908 | 207.846096908 | 0 | 0 |
| sling_tension | 4 | vertical_force_per_leg_kn | 120 | 120 | 0 | 0 |
| sling_tension | 5 | tension_per_leg_kn | 120 | 120 | 0 | 0 |
| sling_tension | 5 | left_horizontal_force_kn | 0 | 0 | 0 | not established |
| sling_tension | 5 | right_horizontal_force_kn | 0 | 0 | 0 | not established |
| sling_tension | 5 | vertical_force_per_leg_kn | 120 | 120 | 0 | 0 |
| sn_fatigue_life | 1 | miner_damage_over_design_life | 0.030220910192 | 0.030220910192 | 0 | 0 |
| sn_fatigue_life | 1 | fatigue_life_years | 496.345077124 | 496.345077124 | 0 | 0 |
| sn_fatigue_life | 2 | miner_damage_over_design_life | 0.030220910192 | 0.030220910192 | 0 | 0 |
| sn_fatigue_life | 2 | fatigue_life_years | 496.345077124 | 496.345077124 | 0 | 0 |
| sn_fatigue_life | 3 | miner_damage_over_design_life | 0.0413044508101 | 0.0413044508101 | 6.93889e-18 | 1.67994e-14 |
| sn_fatigue_life | 3 | fatigue_life_years | 363.156989278 | 363.156989278 | -5.68434e-14 | -1.56526e-14 |
| sn_fatigue_life | 4 | miner_damage_over_design_life | 0.0661043826897 | 0.0661043826897 | 5.55112e-17 | 8.3975e-14 |
| sn_fatigue_life | 4 | fatigue_life_years | 226.913850333 | 226.913850333 | -1.98952e-13 | -8.76773e-14 |
| sn_fatigue_life | 5 | miner_damage_over_design_life | 0.125633637851 | 0.125633637851 | 1.11022e-16 | 8.83699e-14 |
| sn_fatigue_life | 5 | fatigue_life_years | 119.394775608 | 119.394775608 | -9.9476e-14 | -8.33169e-14 |
| snapback_energy | 1 | line_stretch_m | 0.8 | 0.8 | 0 | 0 |
| snapback_energy | 1 | stored_energy_kj | 19.6133 | 19.6133 | 0 | 0 |
| snapback_energy | 2 | line_stretch_m | 3.2 | 3.2 | 0 | 0 |
| snapback_energy | 2 | stored_energy_kj | 313.8128 | 313.8128 | 0 | 0 |
| snapback_energy | 3 | line_stretch_m | 12 | 12 | 0 | 0 |
| snapback_energy | 3 | stored_energy_kj | 4412.9925 | 4412.9925 | 0 | 0 |
| snapback_energy | 4 | line_stretch_m | 15.2 | 15.2 | 0 | 0 |
| snapback_energy | 4 | stored_energy_kj | 7080.4013 | 7080.4013 | 9.09495e-13 | 1.28452e-14 |
| snapback_energy | 5 | line_stretch_m | 16 | 16 | 0 | 0 |
| snapback_energy | 5 | stored_energy_kj | 7845.32 | 7845.32 | 0 | 0 |
| stability_weight | 1 | required_weight_n_per_m | 300 | 300 | 0 | 0 |
| stability_weight | 1 | weight_margin_n_per_m | 300 | 300 | 0 | 0 |
| stability_weight | 1 | lateral_utilisation | 0.5 | 0.5 | 0 | 0 |
| stability_weight | 1 | vertical_utilisation | 0.1 | 0.1 | 0 | 0 |
| stability_weight | 2 | required_weight_n_per_m | 610 | 610 | 0 | 0 |
| stability_weight | 2 | weight_margin_n_per_m | -10 | -10 | 0 | 0 |
| stability_weight | 2 | lateral_utilisation | 1.01538461538 | 1.01538461538 | 0 | 0 |
| stability_weight | 2 | vertical_utilisation | 0.3 | 0.3 | 0 | 0 |
| stability_weight | 3 | required_weight_n_per_m | 460 | 460 | 0 | 0 |
| stability_weight | 3 | weight_margin_n_per_m | 140 | 140 | 0 | 0 |
| stability_weight | 3 | lateral_utilisation | 0.872727272727 | 0.872727272727 | 0 | 0 |
| stability_weight | 3 | vertical_utilisation | 0 | 0 | 0 | not established |
| stability_weight | 4 | required_weight_n_per_m | 96 | 96 | 0 | 0 |
| stability_weight | 4 | weight_margin_n_per_m | 504 | 504 | 0 | 0 |
| stability_weight | 4 | lateral_utilisation | 0.447058823529 | 0.447058823529 | 0 | 0 |
| stability_weight | 4 | vertical_utilisation | 0.16 | 0.16 | 0 | 0 |
| stability_weight | 5 | required_weight_n_per_m | 144 | 144 | 0 | 0 |
| stability_weight | 5 | weight_margin_n_per_m | 456 | 456 | 0 | 0 |
| stability_weight | 5 | lateral_utilisation | 0.24 | 0.24 | 0 | 0 |
| stability_weight | 5 | vertical_utilisation | 0.24 | 0.24 | 0 | 0 |
| submerged_pipe_weight | 1 | submerged_weight_n_per_m | -234.243843771 | -234.243843771 | 0 | 0 |
| submerged_pipe_weight | 1 | coated_diameter_m | 0.41 | 0.41 | 0 | 0 |
| submerged_pipe_weight | 2 | submerged_weight_n_per_m | 925.957574028 | 925.957574028 | 0 | 0 |
| submerged_pipe_weight | 2 | coated_diameter_m | 0.44 | 0.44 | 0 | 0 |
| submerged_pipe_weight | 3 | submerged_weight_n_per_m | 1538.33157955 | 1538.33157955 | 2.27374e-13 | 1.47805e-14 |
| submerged_pipe_weight | 3 | coated_diameter_m | 0.48 | 0.48 | 0 | 0 |
| submerged_pipe_weight | 4 | submerged_weight_n_per_m | 2642.26901679 | 2642.26901679 | 0 | 0 |
| submerged_pipe_weight | 4 | coated_diameter_m | 0.56 | 0.56 | 0 | 0 |
| submerged_pipe_weight | 5 | submerged_weight_n_per_m | -320.055563531 | -320.055563531 | 0 | 0 |
| submerged_pipe_weight | 5 | coated_diameter_m | 0.4 | 0.4 | 0 | 0 |
| tank_sloshing_period | 1 | convective_period_s | 9.34618356863 | 9.34618356863 | -1.77636e-15 | -1.90062e-14 |
| tank_sloshing_period | 2 | convective_period_s | 6.34644448639 | 6.34644448639 | 0 | 0 |
| tank_sloshing_period | 3 | convective_period_s | 5.2271202007 | 5.2271202007 | -8.88178e-16 | -1.69917e-14 |
| tank_sloshing_period | 4 | convective_period_s | 5.10014192774 | 5.10014192774 | -1.77636e-15 | -3.48296e-14 |
| tank_sloshing_period | 5 | convective_period_s | 41.1627795223 | 41.1627795223 | -7.10543e-15 | -1.72618e-14 |
| thermal_growth | 1 | thermal_strain | -0.0006 | -0.0006 | 0 | 0 |
| thermal_growth | 1 | free_growth_mm | -450 | -450 | -5.68434e-14 | -1.26319e-14 |
| thermal_growth | 1 | free_growth_m | -0.45 | -0.45 | -1.11022e-16 | -2.46716e-14 |
| thermal_growth | 2 | thermal_strain | 0 | 0 | 0 | not established |
| thermal_growth | 2 | free_growth_mm | 0 | 0 | 0 | not established |
| thermal_growth | 2 | free_growth_m | 0 | 0 | 0 | not established |
| thermal_growth | 3 | thermal_strain | 0.00048 | 0.00048 | 0 | 0 |
| thermal_growth | 3 | free_growth_mm | 360 | 360 | 5.68434e-14 | 1.57898e-14 |
| thermal_growth | 3 | free_growth_m | 0.36 | 0.36 | 5.55112e-17 | 1.54198e-14 |
| thermal_growth | 4 | thermal_strain | 0.0021 | 0.0021 | 0 | 0 |
| thermal_growth | 4 | free_growth_mm | 1575 | 1575 | 2.27374e-13 | 1.44364e-14 |
| thermal_growth | 4 | free_growth_m | 1.575 | 1.575 | 2.22045e-16 | 1.40981e-14 |
| thermal_growth | 5 | thermal_strain | -0.0036 | -0.0036 | 0 | 0 |
| thermal_growth | 5 | free_growth_mm | -2700 | -2700 | 0 | 0 |
| thermal_growth | 5 | free_growth_m | -2.7 | -2.7 | -4.44089e-16 | -1.64477e-14 |
| towline_load | 1 | required_towline_mbl_t | 50 | 50 | 0 | 0 |
| towline_load | 1 | required_bridle_leg_ulc_t | 62.5 | 62.5 | 0 | 0 |
| towline_load | 2 | required_towline_mbl_t | 120 | 120 | 0 | 0 |
| towline_load | 2 | required_bridle_leg_ulc_t | 150 | 150 | 0 | 0 |
| towline_load | 3 | required_towline_mbl_t | 175 | 175 | 0 | 0 |
| towline_load | 3 | required_bridle_leg_ulc_t | 215 | 215 | 0 | 0 |
| towline_load | 4 | required_towline_mbl_t | 200 | 200 | 0 | 0 |
| towline_load | 4 | required_bridle_leg_ulc_t | 240 | 240 | 0 | 0 |
| towline_load | 5 | required_towline_mbl_t | 2000 | 2000 | 0 | 0 |
| towline_load | 5 | required_bridle_leg_ulc_t | 2040 | 2040 | 0 | 0 |
| wave_number | 1 | wave_number_rad_per_m | 0.0628318530718 | 0.0628318530718 | -1.38778e-17 | -2.20872e-14 |
| wave_number | 1 | wavelength_m | 100 | 100 | 1.42109e-14 | 1.42109e-14 |
| wave_number | 1 | phase_speed_m_s | 3.13003369162 | 3.13003369162 | 4.44089e-16 | 1.4188e-14 |
| wave_number | 2 | wave_number_rad_per_m | 0.0897597901026 | 0.0897597901026 | 0 | 0 |
| wave_number | 2 | wavelength_m | 70 | 70 | 0 | 0 |
| wave_number | 2 | phase_speed_m_s | 7.80152651136 | 7.80152651136 | -8.88178e-16 | -1.13847e-14 |
| wave_number | 3 | wave_number_rad_per_m | 0.0523598775598 | 0.0523598775598 | 6.93889e-18 | 1.32523e-14 |
| wave_number | 3 | wavelength_m | 120 | 120 | -1.42109e-14 | -1.18424e-14 |
| wave_number | 3 | phase_speed_m_s | 13.1085885081 | 13.1085885081 | -1.77636e-15 | -1.35511e-14 |
| wave_number | 4 | wave_number_rad_per_m | 0.0785398163397 | 0.0785398163397 | 0 | 0 |
| wave_number | 4 | wavelength_m | 80 | 80 | 0 | 0 |
| wave_number | 4 | phase_speed_m_s | 11.1760815735 | 11.1760815735 | 0 | 0 |
| wave_number | 5 | wave_number_rad_per_m | 0.0349065850399 | 0.0349065850399 | 6.93889e-18 | 1.98785e-14 |
| wave_number | 5 | wavelength_m | 180 | 180 | -2.84217e-14 | -1.57898e-14 |
| wave_number | 5 | phase_speed_m_s | 16.7641223603 | 16.7641223603 | -3.55271e-15 | -2.11924e-14 |
| weather_window | 1 | calm_hours_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 1 | workability_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 1 | number_of_windows_long_enough | 4 | 4 | 0 | 0 |
| weather_window | 1 | longest_window_hours | 4 | 4 | 0 | 0 |
| weather_window | 2 | calm_hours_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 2 | workability_pct | 54.5454545455 | 54.5454545455 | 0 | 0 |
| weather_window | 2 | number_of_windows_long_enough | 2 | 2 | 0 | 0 |
| weather_window | 2 | longest_window_hours | 4 | 4 | 0 | 0 |
| weather_window | 3 | calm_hours_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 3 | workability_pct | 36.3636363636 | 36.3636363636 | 0 | 0 |
| weather_window | 3 | number_of_windows_long_enough | 1 | 1 | 0 | 0 |
| weather_window | 3 | longest_window_hours | 4 | 4 | 0 | 0 |
| weather_window | 4 | calm_hours_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 4 | workability_pct | 0 | 0 | 0 | not established |
| weather_window | 4 | number_of_windows_long_enough | 0 | 0 | 0 | not established |
| weather_window | 4 | longest_window_hours | 8 | 8 | 0 | 0 |
| weather_window | 5 | calm_hours_pct | 72.7272727273 | 72.7272727273 | 0 | 0 |
| weather_window | 5 | workability_pct | 54.5454545455 | 54.5454545455 | 0 | 0 |
| weather_window | 5 | number_of_windows_long_enough | 2 | 2 | 0 | 0 |
| weather_window | 5 | longest_window_hours | 2 | 2 | 0 | 0 |
| wind_lcoe | 1 | LCOE per unit capital | 0.0319634703196 | 0.0319634703196 | 6.93889e-18 | 2.17088e-14 |
| wind_lcoe | 1 | net_capacity_factor_percent | 25 | 25 | 0 | 0 |
| wind_lcoe | 2 | LCOE per unit capital | 0.0256849315068 | 0.0256849315068 | 3.46945e-18 | 1.35077e-14 |
| wind_lcoe | 2 | net_capacity_factor_percent | 40 | 40 | 0 | 0 |
| wind_lcoe | 3 | LCOE per unit capital | 0.0228310502283 | 0.0228310502283 | 3.46945e-18 | 1.51962e-14 |
| wind_lcoe | 3 | net_capacity_factor_percent | 50 | 50 | 0 | 0 |
| wind_lcoe | 4 | LCOE per unit capital | 0.0228310502283 | 0.0228310502283 | 3.46945e-18 | 1.51962e-14 |
| wind_lcoe | 4 | net_capacity_factor_percent | 60 | 60 | -7.10543e-15 | -1.18424e-14 |
| wind_lcoe | 5 | LCOE per unit capital | 0.00913242009132 | 0.00913242009132 | 1.73472e-18 | 1.89952e-14 |
| wind_lcoe | 5 | net_capacity_factor_percent | 100 | 100 | 0 | 0 |
