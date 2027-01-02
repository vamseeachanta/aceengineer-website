# Published numbers checked against the 19 December 2026 engine corrections

## Answer

**Monday's release has one stale column: Table C4 of the offshore wind Part 1 PR (#274). PR #272 (AI data centres) is clear.** #274 Appendix C, Table C4 prints "Workable hours (%)" as 80, 84, 71 and 71. digitalmodel #5011, merged 19 December, changed what `workability_pct` means. On the corrected engine the column gives 79, 81, 67 and 67. The old values are now reported as `calm_hours_pct`. No conclusion of Part 1 changes. Every other number in the PR reproduces: vessel days, waiting on weather, capital cost and LCOE. A comment with the proposed fix is on PR #274. #272 is clear: its NPV, IRR, payback and breakeven values reproduce exactly on digitalmodel and worldenergydata main.

**Pages already published are wrong in three places, and one more is wrong in basis only:**

1. **`calculators/fatigue-sn-curve.html`.** The BS 7608 option holds mean-curve constants, not the BS 7608:2014 Table 18 design curves. This is the same defect #5104 fixed in digitalmodel. For class D in air at 100 MPa the page gives 3.99 × 10⁶ cycles; Table 18 gives 1.52 × 10⁶. Across classes B to W the page's lives are 2.3 to 3.4 times too long. A PASS can become a FAIL: for class D, any Miner damage between 0.38 and 1.0.
   - The free-corrosion option (log a − 0.3) gives 1.58 times the life of the #5106 rule (life ÷ 3, BS 7608 Table 20).
   - The Eurocode 3 set is also wrong, but this is not from today's fixes. Every category's log a is 0.67 to 0.70 above the EN 1993-1-9 definition (Δσc at 2 × 10⁶ cycles, m = 3), so lives are about 5 times too long.
2. **`blog/anode-design-for-offshore-assets.html`.** digitalmodel #5019 (merged 19 December) changes the end-of-life anode geometry to DNV-RP-B401 (2010) 7.9.3 to 7.9.6. The 84.1 m jacket needs **595** anodes, not 575, and final current now governs, not initial current. The manifold falls from 64 to 50 and the monopile from 48 to 40. The wind jacket (424), the pipeline (34) and the riser are unchanged.
3. **`newsletter/issue-002-energy-street/index.html`.** Table 1 holds the same counts. The newsletter's finding still holds: each structure needs the same count on all four B401 editions. Only the counts change.
4. **`demos/jumper-installation.html`, basis only.** "Dynamic Cap" multiplies the crane SWL by 1.3. digitalmodel #5175 (merged) applies the factor to the load instead: utilisation = load × 1.3 / SWL. The demo prints no lift weight; the audit took about 50 t (65 t factored) as the illustrative lift. On that basis utilisation is 0.84 for the SZ crane and 0.65 for the DZ crane, so both still pass.

**Three pages change when open fix PRs merge.**
- `demos/wall-thickness.html` (#5182, #5186): DNV-ST-F101 requires the thickest wall of the three codes (the "most conservative" in Chart 4) in place of PD 8010-2, and the 50 km steel difference goes from 363 to 403 t.
- `blog/npv-analysis-deepwater-field-development.html` (#2420): code and prose only; no number changes.
- `blog/engineering-calculations-inside-chatgpt-and-claude.html` (#5158, #5185): status wording only.

**No public MCP tool is affected.** The `anode-design` tool already uses the 0.9 L end-of-life geometry. `sn-fatigue-life` holds only the DNV-RP-C203 (2011) tables, which match the engine.

**Count.** 241 files were checked: 225 under `content/` on main (202 HTML pages, plus partials, Markdown, JSON and media) and 16 pages in the two release PRs. Downloadable data under `assets/data/` and `assets/articles/` was checked with the pages that use it. Eight pages need correction now (4) or when fixes merge (3), plus one table column in #274. The source of three case-study IRR sets could not be traced (see "Not established").

## Basis

- **Corrections read:**
  - digitalmodel `docs/qa/2026-12-19-code-variation-findings.md`
  - digitalmodel `fix(` PRs opened or merged on 19 December: 70 PRs, listed by the REST search `is:pr created:2026-12-19` / `merged:2026-12-19`
  - worldenergydata #2408, #2410, #2415, #2416, #2418 and #2420
- **Engine trees:**
  - digitalmodel main at `a4fa09ee`. origin/main has since added only two docs commits, `7aead31e` and `383a183e`, which touch no module used here.
  - Open fixes were run at their PR heads: #5105, #5106, #5125, #5182, #5185 and #5186 in digitalmodel, and #2420 in worldenergydata.
  - "Before" values were run at the commit each page pins, or at the parent of the fix.
- **Status codes in the tables:**
  - **a**: wrong now against merged code.
  - **b**: changes when an open fix PR merges.
  - **c**: checked, not affected.
  - **u**: source not traced.

## Table 1. Release PRs due Monday 21 December

| PR | Page | Numbers from an affected function | Source and recomputation | Old → new | Conclusion changes? | Status |
|---|---|---|---|---|---|---|
| #272 | `blog/ai-data-center-megaproject-cost-and-constraints.html`, `ai-data-center-appendix-a-cost-method-sources.html` (Figure 2 of Part 1, Figures A1, A2, Table A10) | NPV at 8/10/12 %, IRR, pre-tax IRR, payback, breakeven revenue, LNG terminal NPV and IRR | `digitalmodel.power.datacenter.campus_economics.run` on the worldenergydata input table. The PR's `scripts/articles/ai_data_center_economics.json` was regenerated on main and compared field by field. Its own `npv` discounts annual flows mid-year, so the #2410 month-as-year defect does not arise. Its own `irr` raises on more than one root, so the #2420 root choice does not arise | No difference in any field (base NPV −4.146 / −6.602 / −8.360 USD bn; IRR 5.6 %) | No | c |
| #272 | other five pages (`cost-per-gigawatt`, `power-and-long-lead-equipment`, `campus-map-stages-and-sponsors`, `announcement-cost-check`, `appendix-b-campus-tables`) | None. The gas figures are MMBtu/d scaled from one contract (665,000 / 4.4 GW); no Btu/cf or BOE factor is used | n/a | n/a | No | c |
| #274 | `blog/offshore-wind-farms-what-goes-in-cost-and-limits/bottom-up-model-method-and-results.html`, Table C4 | "Workable hours (%)" per operation | `python -m digitalmodel.wind_energy` rerun on main, compared with `data/bottom-up-workflow-results.json`. The only differences are `workability_pct` (#5011) and the new `calm_hours_pct` field | 80 / 84 / 71 / 71 → 79.0 / 80.6 / 66.9 / 66.9 (`calm_hours_pct` = 80.1 / 83.9 / 70.7 / 70.7) | No. 519 vessel days, 146 days of waiting, 4,447 USD/kW and 107 USD/MWh are unchanged | a (stale label/value) |
| #274 | the other eight Part 1 pages (1A to 1E, Appendices A, B and D) | Workflow results: CF, wake loss, monopile, installation days, capex, LCOE. Sensitivities JSON | Same rerun; sensitivities match exactly. `solve_dispersion` is unchanged by #5125. The monopile screen uses `wind_energy.monopile`, not a pile-capacity or wall-thickness function, and states that it covers no fatigue or soil capacity | No change | No | c |

Table 1. Release PRs. Sources: PR heads `desk/mpdc1` and `desk/wind1` as of 18 December; digitalmodel main `a4fa09ee`; worldenergydata main.

## Table 2. Pages under `content/` that use, or sit beside, an affected function

| Page | Numbers from an affected function | Source and recomputation | Old → new | Conclusion changes? | Status |
|---|---|---|---|---|---|
| `calculators/fatigue-sn-curve.html` | BS 7608 S-N lives (air, free corrosion), API WJ / X / X′, Eurocode 3 | Inline `snCurves` (page lines 410 to 445). Compared with `fatigue.sn_library` on main (class D = 12.18, pinned by #5104) and at the #5106 head, and with EN 1993-1-9 log a = log(2e6) + 3 log Δσc | BS 7608 D, air, 100 MPa: 3.99e6 → 1.51e6. D, 50 MPa: 3.19e7 → 1.37e7. Ratios at 100 MPa: B 2.34, C 2.56, E 3.14, F 2.74, F2 3.01, G 2.30, W 3.39. Free corrosion D, 100 MPa: 7.96e5 → 5.05e5 (#5106). API WJ 100 MPa: 4.07e5 → 3.02e6 (the page's life is 7.4 times shorter than the #5106 curve). X and X′ have no held source (#5106 refuses them). Eurocode cat. 71: log a 12.543 → 11.855 (4.9 times) | Yes. A BS 7608 or Eurocode PASS can become FAIL | a (BS 7608 air, Eurocode); b (free corrosion, API, #5106) |
| `calculators/fatigue-life-calculator.html` | DNV-RP-C203 lives | `assets/js/dnv-c203-sn-engine.js`; every log a, m, knee and k equals `fatigue/c203_sn_tables.py` (2011 Tables 2-1 to 2-3), the table #5039 points the legacy presets at | No change | No | c |
| `calculators/mooring-fatigue.html` | Chain T-N life | `assets/js/mooring-fatigue-engine.js`: studless aD 6.0e10, studlink 1.2e11, m 3, two-bar area. Equal to E301 (2018) Table 4 as pinned at the #5105 head. Default case: S 63.662 MPa, N 232,547, 4.65 years in both JS and Python. The calculator never used a welded class | No change | No | c (optional DFF prose, see below) |
| `blog/anode-design-for-offshore-assets.html` | Anode counts, Figure 1b, governing case | Case files `tests/fixtures/cathodic_protection/workflow_inputs/*.yml` run through `engine_adapter.run_cathodic_protection` at the pinned commit `09089a12` (reproduces the page) and on main | Jacket 84.1 m: 575 (initial governs) → 595 (final governs). Manifold 64 → 50. Monopile 48 → 40. Wind jacket 424, pipeline 34 and riser unchanged | Partly. Which case governs the 84.1 m jacket changes. The jacket count rises 3.5 %, so the old count was 20 anodes short of the B401 7.9 final-current requirement | a (#5019) |
| `newsletter/issue-002-energy-street/index.html` | Table 1 counts by edition, embedded chart JSON | Same run for editions 2005, 2010, 2017 and 2021 | Jacket 84 m 575 → 595 on all four. Manifold 64 → 50 on all four. Monopile 48 → 40 on all four | No. "Same count on all four editions" still holds | a (#5019) |
| `demos/jumper-installation.html` | "Dynamic Cap" 100.75 Te and 130.0 Te | `marine_ops/installation/jumper_lift.py` `CraneConfig.dynamic_capacity_te = swl_te * ddf` (unchanged); #5175 (merged) applies DAF to the load (API Spec 2C 3.1.2(a)) | Basis: SWL × 1.3 → load × 1.3 / SWL. For an assumed ~50 t illustrative lift (the demo prints none): SZ 0.50 → 0.84, DZ 0.38 → 0.65 | No. Both PASS | a (basis only) |
| `demos/wall-thickness.html` | DNV-ST-F101 min WT, Charts 1, 3, 4 | `examples/demos/gtm/demo_02_wall_thickness_multicode.py` rerun before #5088, before #5074, on main, and at the #5182 and #5186 heads. Merged #5074 and #5088 change no demo number | DNV min WT (mm) 8.51/10.79/13.19/15.47/19.14/23.65 → 8.68/10.96/13.41/15.69/19.48/24.04 (#5182). Most conservative code PD 8010-2 → DNV-ST-F101. 50 km extra steel 363 → 403 t. API burst cells +8 % (#5186), e.g. 6" 20 MPa 0.254 → 0.274 | Partly. The Chart 4 message changes; no pass/fail flips in 72 cases | b (#5182, #5186) |
| `blog/npv-analysis-deepwater-field-development.html` | IRR code snippet and prose; no IRR value published | `npf.irr` at line 437 returns the root closest to zero. A stream ending in abandonment, which the page recommends including, has two roots | No number | No | b (#2420; text only) |
| `blog/engineering-calculations-inside-chatgpt-and-claude.html` | Table 2: burst 35.97 MPa, collapse 21.63/35.15/27.44 MPa, corroded capacity 4,698/6,286 psi. Table 5 status words | Ports of `api_burst_pressure`, `api_collapse_pressure` and `dnv_f101_single_defect` (unfactored), none of which a fix touches; recomputed by hand. Table 5 calls containment (#5158), RP 1111 combined (#5113) and the F105 allowable span (#5185) "Tested" | No number changes | No | b (wording) |
| `case-studies/bsee-field-economics.html` and `assets/data/field_economics_*` | NPV 6,078.1 USD M, payback, IRR placeholder | `scripts/generate_field_economics_data.py` discounts monthly at (1+r)^(k/12). Recomputed with FDAS `calculate_all_metrics` on main and the #2420 head | NPV unchanged (old month-as-year convention would give −568.6). IRR is a placeholder (one sign change; FDAS gives 73.0 %/yr) | No | c |
| `calculators/npv-field-development.html` | Runtime only | `assets/js/npv-calculator-engine.js`: annual discounting; IRR picks the highest downward crossing, the same as #2420 for an abandonment stream; MIRR equals `npf.mirr` | Defaults: NPV −245.2 USD M, no IRR, MIRR 6.46 %, as FDAS | No | c |
| `blog/mars-tension-leg-platform-hurricane-katrina.html` | IRR 36.0 / 35.6 / 35.5 %; NPV; decline; chain items cited third-party | Generation script not in any repo. Each IRR equals the single zero crossing of the published `fig1-npv-lost-to-outage.csv`. The worked example uses (1+r)^(k/12). Decline is a page-own exponential fit, not `FieldAggregationDashboard` | No change found | No | u (IRR script); c otherwise |
| `blog/typhoon-tension-leg-platform-hurricane-rita.html` + 7 sub-pages | IRR 23 / 17 / 11 %, NPV, Arps fit, "1 Mcf = 1 MMBtu" | Script not traced. IRRs equal the single crossings in `fig1-npv-with-without-loss.csv` (22.82 / 16.80 / 10.62 %). Monthly discounting is stated; abandonment is stated as excluded. The gas convention is a stated 1,000 Btu/cf, not the changed constant | No change found | No | u (IRR script); c otherwise |
| `blog/shenandoah-intrinsic-value-handover-value.html` + 6 sub-pages | IRR 4 %, about 27 %, −98 / −93 % | Script not traced. Crossings in `fig1-npv-by-party.csv` are 4.29 % and 26.62 %. The negative IRRs have one sign change, and #2420 keeps a single negative root. Gas at 1 Mcf = 1 MMBtu (stated); with 1,036 Btu/cf revenue would rise about 0.14 %, which cannot change the sign of NPV | No change found | No | u (IRR script); c otherwise |
| `blog/how-many-years-of-exports-pay-back-an-lng-terminal.html`, `lng-series-appendix-c-…` | Fee 2.16 / 3.47 USD per MMBtu; payback | digitalmodel LNG export economics via `lng_export_economics.json`. Recomputed: 11.8 bn × CRF(8 %, 20 y) / 468 M MMBtu + 0.81 × 520/468 = 3.468. Energy from 52 MMBtu/t (IGU), not a Btu/cf factor | No change | No | c |

Table 2. Pages with a number from, or a claim about, an affected function. Old values were run at each page's pinned commit or at the parent of the fix, and new values on main or at the open PR head.

## Table 3. Checked and not affected

Each page below either holds no number from an affected function, or names one only in navigation, prose, formulas or cited third-party values.

- **Fatigue, mooring and lifting:** `calculators/index.html`, `standards/dnv-rp-c203-fatigue.html`, `standards/mooring-line-fatigue.html`, `standards/fpso-spread-mooring-api-rp-2sk.html`, `standards/synthetic-rope-mooring.html`, `blog/sn-curves-stress-concentration-girth-weld-fatigue.html`, `blog/machine-learning-fatigue-prediction.html`, `blog/offshore-engineering-standards.html`, `blog/fracture-mechanics-fundamentals.html`, `blog/open-source-engineering-tools.html`, `blog/api-6a-flanges-pressure-tension-bending.html`, `blog/jackup-failure-analysis-road-map.html`, `blog/cfd-offshore-engineering.html`, `blog/risk-based-inspection-planning.html`, `case-studies/offshore-platform-fatigue-optimization.html`, `case-studies/wind-turbine-foundation-analysis.html`, `case-studies/orcaflex-riser-sensitivity-automation.html`, `demos/mudmat.html`, `demos/pipelay.html`, `outreach/fowt-mooring-screening.html`, `solutions/floating-marine.html`, `engineering.html`, `digitalmodel/buckling/ship-plate-buckling.html`, `digitalmodel/hydro/short-horizon-motion-forecast.html`, `reports/sloshing/dual-connected-tanks.html`, `newsletter/issue-002-jackup-method/index.html`.
  - The girth-weld article's DNV-RP-C203 values come from `c203_sn_tables.py` at its pinned commit, which no fix changed.
- **Weather windows:**
  - `blog/mudmat-installation-weather-windows.html`: DAF 1.30 is applied to the load in `demo_03`, and the windows come from `orcaflex/weather_window.py`, which #5011 did not change.
  - `blog/wait-on-weather-wave-persistence-monthly-windows.html`: uses `weather_downtime.py`, which #5011 did not change. Its calm-hours estimate is labelled as such.
- **Untraced, illustrative:**
  - `demos/mooring.html`: the "Acceptable %" values (90/97/87/93) are labelled illustrative. No MooringDesigner (#5179) output was found. Status u.
- **Pipeline, dents, spans, upheaval:** `calculators/wall-thickness.html` and `calculators/on-bottom-stability.html` (runtime only; see side findings), `demos/freespan.html` (self-contained script that imports no free-span function; see side findings), `demos/index.html`, `case-studies/multi-code-wall-thickness-comparison.html`, `case-studies/pipeline-on-bottom-stability-assessment.html`, `case-studies/subsea-fea-automation.html`, `case-studies/index.html`, `standards/dnv-st-f101-wall-thickness.html`, `standards/dnv-rp-f105-free-span-viv.html`, `standards/pipeline-upheaval-buckling.html`, `standards/riser-combined-loading.html`, `standards/api-579-fitness-for-service.html`, `standards/index.html`, `standards/dynacard-diagnostics.html`, `standards/dnv-rp-b401-cathodic-protection.html`, `solutions/subsea-pipelines-integrity.html`, `solutions/index.html`, `blog/macondo-drill-pipe-buckling-inside-bop.html` (uses `riser/effective_tension.py`, which #5180 does not touch), `blog/run-rerate-or-repair-api-579-pressure-vessel.html`, `blog/deckhand-studies-published-with-data-code-and-prompt.html`, `blog/tapered-cantilever-benchmark-manual-versus-ai-assisted-work.html`, `blog/one-engineering-task-timed-with-and-without-an-ai-assistant.html`, `blog/ai-native-structural-analysis.html`, `outreach/index.html`, `outreach/vessel-contractor-brochure.html`, `api-catalog.html`, `platform.html`, `about.html`, `faq.html`, `contact.html`, `newsletter/issue-002-main-street/index.html`, `data/case-study-summaries.json`.
  - No page publishes a dent-screen result (#5129), an F101 corroded-pipe usage (#5162), an upheaval force (#5180), a pile capacity (#5183), jacket member or joint checks (#5147, #5178), a towline (#5123) or a padeye (#5107).
- **Economics, decline, BOE:** `calculators/decline-curve.html`, `calculators/dynacard-diagnostics.html`, `demos/dynacard.html`, `standards/field-economics-npv.html`, `standards/arps-decline-curve.html`, `blog/gulf-of-mexico-production-data-access.html` (code snippet; optional fix below), `blog/energy-data-automation-pipelines.html`, `blog/building-confidence-in-engineering-work-with-ai.html`, `blog/digital-twins-offshore-assets.html`, `blog/CLI.md`, `blog/MIGRATION_GUIDE.md`, `blog/PHASE_2_TIER_1_COVERAGE_EXPANSION.md`, `blog/AI_USAGE_GUIDELINES.md`, `blog/index.html`, `energy.html`, `solutions/wells-subsurface.html`, `newsletter/topics/why-the-model-you-use-matters/index.html`, `blog/macondo-blowout-engineering-analysis-road-map.html` (no economics computed yet; see the C21 note), `blog/lng-export-terminals-megaproject-cost-and-constraints.html`, `blog/lng-series-appendix-a-construction-cost-and-overruns.html`, `blog/lng-series-appendix-b-projects-maps-and-limits.html`, `blog/lng-series-appendix-d-method-limits-and-sources.html`, `blog/what-an-lng-export-terminal-costs.html`, `blog/what-gets-an-lng-terminal-built.html`, `blog/where-us-lng-goes-and-what-a-cargo-is-worth.html`, `blog/gulf-of-america-well-completions-public-data.html`, `blog/us-offshore-injury-rates-and-causes-2013-to-2024.html`.
  - No page or engine uses the changed 1,028/1,036 Btu/cf, 0.177/0.17862 BOE or 1.0545 GJ factors.
- **No affected keyword (108 files).** Every remaining file under `content/` was scanned for all affected topics: S-N, chain, lug/padeye, containment, RP 1111, towline, dent, jacket, pile, free span, upheaval, wall thickness, sling/DAF, IRR, NPV, MIRR, decline, BOE/Btu/Mcf, workability. Hits were read in context; the 10 hits found were CSS class names or navigation links.
  - Files: `404.html`, `ai-automation/index.html`, `blog/3d-printed-bridge-design-and-testing.html`, `blog/AGENT_OS_COMMANDS.md`, `blog/AI_AGENT_ORCHESTRATION.md`, `blog/COMMANDS.md`, `blog/HTML_REPORTING_STANDARDS.md`, `blog/IMO_GISIS_DOWNLOAD_SETUP.md`, `blog/INSTALLATION_LLM.md`, `blog/MANDATORY_SLASH_COMMAND_ECOSYSTEM.md`, `blog/gulf-of-america-well-interventions-public-data.html`, `blog/hse-statistics-reading-an-incident.html`, `blog/marine-safety-data-sources-comprehensive.md`, `blog/marine-safety-incident-analysis.html`, `blog/mpd-adoption-drillship-2026.md`, `blog/mpd-adoption-linkedin-2026.md`, `blog/one-place-to-work.html`, `blog/petrophysics.md`, `blog/pid-rule-checks-planted-errors.html`, `blog/python-engineering-automation.html`, `blog/rod-pump-pumping-unit-gearbox-torque-counterbalance.html`, `blog/tank-sloshing-cfd-verification-ai-training-exercise.html`, `calculators/drilling-rig-selector.html`, `capabilities/index.html`, `case-studies/figures.json`, `case-studies/marine-safety-correlation.html`, `data/_example/index.html`, `deckhand-api.html`, `deckhand.html`, `digitalmodel/_assets/brand.css`, `digitalmodel/cfd/sloshing-cfd-study.html`, `digitalmodel/cfd/viz/effect-of-roll.gif`, `digitalmodel/cfd/viz/free-decay-mode.png`, `digitalmodel/cfd/viz/roll-cycle-montage.png`, `digitalmodel/cfd/viz/shallow-bore-montage.png`, `index.html`, `mcp/index.html`, `methodology/compliance-dashboard/index.html`, `methodology/compound-engineering/index.html`, `methodology/cross-review/index.html`, `methodology/enforcement/index.html`, `methodology/multi-agent-parity/index.html`, `methodology/orchestrator-worker/index.html`, `newsletter/charts/completion-strata/index.html`, `newsletter/charts/diffraction-heave/index.html`, `newsletter/charts/field-depth/index.html`, `newsletter/charts/hse-drilling/index.html`, `newsletter/feed.xml`, `newsletter/index.html`, `newsletter/issue-001-energy-street/index.html`, `newsletter/issue-001-tank-sloshing/index.html`, `newsletter/issue-002-public-data/index.html`, `newsletter/rod-pump-dynamometer-cards/index.html`, `newsletter/topics/one-place-to-work/index.html`, `outreach/small-operator-brief.html`, `partials/analytics.html`, `partials/case-study-summary.html`, `partials/footer.html`, `partials/head-common.html`, `partials/nav.html`, `partials/one-place-flowchart-style.html`, `partials/one-place-flowchart.html`, `partials/organization-jsonld.html`, `partials/scope-invitation.html`, `partials/service-page.html`, `partials/service-samples.html`, `partials/sloshing-capability-nav.html`, `proof.html`, `reports/diffraction/analysis.html`, `reports/diffraction/aqwa-analysis.html`, `reports/diffraction/comparison.html`, `reports/diffraction/index.html`, `reports/diffraction/orcawave-analysis.html`, `reports/diffraction/orcawave-aqwa-comparison.html`, `reports/index.html`, `reports/sloshing/analysis.html`, `reports/sloshing/browse.html`, `reports/sloshing/comparison.html`, `reports/sloshing/damping-and-sizing.html`, `reports/sloshing/index.html`, `reports/sloshing/study.html`, `reports/sloshing/validation.html`, `reports/sloshing-cfd-analysis.html`, `reports/sloshing-cfd-case.html`, `reports/sloshing-tank-summary.html`, `services/asset-integrity.html`, `services/cathodic-protection.html`, `services/hydrodynamics.html`, `services/marine-installation.html`, `services/offshore-energy-data.html`, `services/riser-analysis.html`, `small-business/index.html`, `solutions/codes-standards-maritime-law.html`, `solutions/design-cad.html`, `solutions/field-development-screening.html`, `solutions/manufacturing-fabrication.html`, `solutions/power-electrical-controls.html`, `standards/bsee-gom-production-data.html`, `standards/catenary-riser.html`, `standards/dnv-rp-b401-cathodic-protection.html`, `standards/dnv-rp-f109-on-bottom-stability.html`, `standards/hull-hydrodynamics-diffraction.html`, `standards/intact-stability-imo.html`, `standards/ocimf-meg4-mooring-loads.html`, `standards/pipeline-lateral-buckling.html`, `standards/vessel-seakeeping.html`, `standards/well-nodal-analysis.html`, `vision.html`.

## Proposed correction text

The owner reviews article changes. No page was edited.

### PR #274, Appendix C, Table C4 (before Monday)

Either of these is enough:

- **Rename the column.** Change "Workable hours (%)" to "Hours within the weather limit (%)" and keep 80, 84, 71 and 71. Add to the table note: "Hours within the limit count every hour at or below the weather limit, including spells shorter than the step."
- **Rebuild on main.** Regenerate `bottom-up-workflow-results.json` on digitalmodel main, keep the heading, and print 79, 81, 67 and 67.

### `calculators/fatigue-sn-curve.html`

- **BS 7608 constants.** Replace `log_a_air` with the Table 18 design values (mean minus two standard deviations), as `sn_library._build_bs7608_curves` holds on main: B 15.00 (m 4), C 13.6262 (m 3.5), D 12.18, E 12.02, F 11.80, F2 11.63, G 11.39, W1 10.9699 (m 3). For class D:
  - `'D': { log_a_air: 12.6007, m1: 3.0, log_a_sw: 12.2007, … }`
  - → `'D': { log_a_air: 12.18, m1: 3.0, … }`
- **BS 7608 info text.**
  - "BS 7608 is a British Standard code of practice for fatigue design and assessment of steel structures."
  - → "BS 7608:2014+A1:2015 design curves, clause 16.2, Table 18 (mean minus two standard deviations). Free corrosion divides the design life by 3 (clause 16.3.4, Table 20)."
- **Free corrosion, BS 7608** (once #5106 merges):
  - `log_a = curve.log_a_sw - 0.3;`
  - → `log_a = curve.log_a_air - Math.log10(3);`
- **API set** (once #5106 merges):
  - WJ becomes log a 12.48 with m 3 to 10⁷ cycles, then 16.13 with m 5 (API RP 2A-WSD 21st edition, Table 5.5.1-1).
  - X and X′ are removed, or labelled "unconfirmed; no held source".
  - Info text: "The X and X' curves are specifically for tubular welded joints." → "Curve WJ (API RP 2A-WSD 21st edition, Table 5.5.1-1) applies to tubular joints on hot-spot stress."
- **Eurocode 3** (not a 19 December fix):
  - Set `log_a_air = log10(2e6) + 3·log10(Δσc)`, for example cat. 71: 12.543 → 11.855; cat. 36: 11.643 → 10.970.
  - Remove the seawater column: EN 1993-1-9 gives no seawater curve, or label the reduction with its source.
- **Test value to pin.** BS 7608 class D in air at 100 MPa = 1.52 × 10⁶ cycles.

### `blog/anode-design-for-offshore-assets.html`

- **Text.**
  - "In Figure 1b, the jackets need 575 and 424 anodes, compared with 25 to 64 on the other assets. Initial current governs the 84.1 m jacket."
  - → "In Figure 1b, the jackets need 595 and 424 anodes, compared with 25 to 50 on the other assets. Final current governs the 84.1 m jacket, with the depleted anode at 0.9 of its length (DNV-RP-B401 (2010) 7.9.4)."
- **Figure 1b labels.** Jacket 84.1 m: 575 → 595. Subsea manifold: 64 → 50. Monopile: 48 → 40.
- **Revision note.** "19 Dec 2026: end-of-life anode geometry per DNV-RP-B401 (2010) 7.9.3 to 7.9.6 (digitalmodel #5019). Counts rerun from the same case files."
- **Source links.** Re-point to the digitalmodel commit that holds #5019 when the page is rebuilt.

### `newsletter/issue-002-energy-street/index.html`

- **Table 1 rows.**
  - "Jacket, 84.1 m water depth … 575 on all four" → "595 on all four"
  - "Monopile … 48 on all four" → "40 on all four"
  - "Subsea manifold … 64 on all four" → "50 on all four"
- **Chart JSON.** `"old":575,"new":575` → 595/595, 48/48 → 40/40, 64/64 → 50/50.
- **Footnote.** "Counts rerun on 19 December 2026 after the end-of-life anode geometry correction (DNV-RP-B401 (2010) 7.9.3 to 7.9.6). The change between editions is unchanged."

### `demos/jumper-installation.html`

- **Header.** "Dynamic Cap" → "Dynamic utilisation (lift × 1.3 / SWL)".
- **Cells.** "100.75 Te" → "0.84", and "130.0 Te" → "0.65". Both use an illustrative 50 t lift that the page should state. Status stays "Go PASS".
- **Upstream.** `jumper_lift.CraneConfig.dynamic_capacity_te` should be retired in digitalmodel, or the demo rerun through `installation.go_no_go`.

### `demos/wall-thickness.html` (when #5182 and #5186 merge)

- **Rebuild.** Regenerate from `demo_02_wall_thickness_multicode.py`; do not hand-edit.
- **Expected table.** DNV-ST-F101 min WT 8.68 / 10.96 / 13.41 / 15.69 / 19.48 / 24.04 mm.
- **Chart 4 annotation.**
  - "On a 50km pipeline, choosing PD 8010-2 over API RP 1111 costs an extra 363 tonnes of steel"
  - → "On a 50 km pipeline, choosing DNV-ST-F101 over API RP 1111 costs an extra 403 tonnes of steel".

### `blog/npv-analysis-deepwater-field-development.html` (#2420)

- **Line 243.** "Can have multiple values (rare)" → "Can have several values when the cash flow changes sign more than once, as it does when abandonment cost is included".
- **Line 437.** `irr = npf.irr(df_annual['cash_flow'].values)` → `irr = internal_rate_of_return(df_annual['cash_flow'].values)  # unique rate >= 0; raises if not unique`, imported from `worldenergydata.common.finance` once #2420 merges.
- **Line 658.** After "include in cash flow" add "; an abandonment cost adds a second, usually negative, IRR, so report the rate at or above zero or judge the project on NPV or MIRR."

### `blog/engineering-calculations-inside-chatgpt-and-claude.html`, Table 5

- **Containment row.** "DNV-ST-F101 pressure containment with design factors … Tested" → "… Tested; until digitalmodel #5158 merges the containment check omits gamma_m and gamma_SC and allows 1.09 to 1.37 times the DNV-OS-F101 Eq. 5.6 pressure".
- **Free-span row.** "DNV-RP-F105 vortex-induced vibration onset and allowable span … Tested" → "… Tested; the allowable span follows the F105 (2006) Sec. 2.3.3 and 2.3.4 screens from digitalmodel #5185".

### Optional, prose only

- **`calculators/mooring-fatigue.html`.**
  - "DNV-OS-E301 applies a Design Fatigue Factor (typically 3-10 depending on consequence/inspectability)"
  - → "DNVGL-OS-E301 (2018) Ch.2 Sec.2 [6.4.2] applies a factor of 5 to a line not regularly inspected ashore; API RP 2SK (2005) 7.5 uses 3 with its own curves. Enter that factor here."
- **`blog/gulf-of-mexico-production-data-access.html`.** The decline snippet should sum lease rows per month before fitting: `groupby('PROD_DATE', as_index=False)['OIL_PROD'].sum()`. This is the #2408 pattern.

## Side findings, not caused by the 19 December fixes

- **`demos/freespan.html`** does not match its own committed results.
  - Acceptable %: 13/20/24/33 on the page against 22/36/46/56 in the results.
  - Chart 3, 8" at 0.2 m/s: 21.1 m on the page against 35.5 m on rerun.
  - Its allowable spans exceed the corrected F105 in-line screen (#5185) by up to about 20 % at 1.0 m/s: 8" 9.45 m against 7.87 m, 12" 13.48 m against 11.22 m, 16" 16.30 m against 13.55 m.
  - It counts INLINE_ONLY as acceptable, which the F105 in-line screen does not allow.
- **`demos/wall-thickness.html`** already drifts from current code in a few DNV cells: 6" 20/25 MPa 0.266/0.354 → 0.269/0.358, and Chart 1, 6" operation 0.458 → 0.508.
- **`demos/index.html` and `outreach/index.html`** name ASME B31.4/B31.8 and DNV-OS-F101 for a demo that runs DNV-ST-F101, API RP 1111 and PD 8010-2.
- **`calculators/wall-thickness.html` collapse** is the elastic (Timoshenko) value, 27.45 MPa for the defaults. API RP 1111 (2009) 4.3.2.1 gives 21.67 MPa unfactored and 15.17 MPa with f_o = 0.7. The page labels the method. Readers should be told it is not the code resistance.
- **`calculators/on-bottom-stability.html`** applies no gamma_SC and computes hydrodynamic forces on the steel OD. The default utilisation is 0.316 against 0.327 on the coated OD.
- **Typhoon pages** link `worldenergydata/docs/articles/megaproject-typhoon/*.md`; those files return 404 on main.
- **Macondo C21 (planned).** digitalmodel `field_development/economics.py` falls back to `npf.irr` (lines 531 to 545), which keeps the root closest to zero after #2420 merges. A stream with decommissioning cost would still report a negative IRR on that path.

## Not established

- The scripts that produced the Mars, Typhoon and Shenandoah NPV and IRR values are not in aceengineer-website, digitalmodel or worldenergydata. Their IRRs were checked only against the zero crossing of each published NPV-versus-rate CSV. Each crossing matches, and each curve crosses zero once between 0 and 35 %. Rerunning these on the #2420 head is not established until the scripts are committed.
- `demos/mooring.html`: the source of the "Acceptable %" values is not traced.
- Other 19 December `fix(` PRs outside the named functions were not traced page by page. This covers diffraction GM (#5013), hydro (#5145), drilling riser (#5036), OrcaFlex reporting and the mudmat/anchor atlases (#5021). The cathodic-protection (#5019) and weather-window (#5011) fixes were checked because a page or release PR uses them.

## Sources

- **digitalmodel:** `docs/qa/2026-12-19-code-variation-findings.md`; PRs #5011, #5019, #5039, #5074, #5088, #5104, #5105, #5106, #5107, #5113, #5123, #5125, #5129, #5147, #5150, #5158, #5162, #5175, #5178 to #5186; main `a4fa09ee`; pinned commit `09089a12` (anode article).
- **worldenergydata:** PRs #2408, #2410, #2415, #2416, #2418, #2420 (head `78e52914`); main at 19 December 13:00 UTC.
- **aceengineer-website:** main `54e1da5`; release PR heads `desk/mpdc1` (#272) and `desk/wind1` (#274).
