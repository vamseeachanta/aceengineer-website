# A floating platform feasibility study through the MCP server

Internal note (PRO-138, aceengineer-website #440). It is not a public page.

The note follows one semisubmersible feasibility study from site data to field
economics. For each step it gives the server's tool today, the tool's limits and
what is missing. For each gap it names the digitalmodel or worldenergydata
function that could fill it, whether that function has a checked reference case,
its run time and whether it can run inside the server. The server is a Node
handler, so "inside the server" means a port of a closed-form or short iterative
function. A solver run does not fit, so for those the note names the stored
result the tool would read instead.

Paths: `DM` is `digitalmodel/src/digitalmodel/`, `DT` is `digitalmodel/tests/`,
`WED` is `worldenergydata/packages/`. Run time: closed form (under 10 ms),
iterative (under 1 s), heavy (over 1 s, or a licensed solver or large data).

## The study, step by step

| Step | Tool on the server today | Its limits | Missing |
|---|---|---|---|
| 1. Site data | `wave_number`, `seabed_pressure`, `scatter_workability` | Linear wave theory; a scatter table supplied by the user | Extreme values (return-period Hs, Hs-Tp contour), design wave, current profile, water depth lookup |
| 2. Hull motions | none | - | Heave natural period, RAO, motion in a sea state |
| 3. Mooring | `mooring_catenary` | One inextensible uniform line; the horizontal tension is an input | System offset under a load, multi-segment lines, line-loss case, stiffness |
| 4. Risers | `current_drag`, `pipe_burst`, `pipe_collapse`, `pipe_combined_loading` | Pipe-wall checks and a drag per metre; no riser system | Top tension, tensioner travel, riser code check along the riser, VIV screen |
| 5. Stability | none (`stability_weight` is pipeline on-bottom stability) | - | Intact and damaged stability of a column-stabilised hull |
| 6. Weight | none | - | Displacement and weight budget |
| 7. Installation weather | `weather_window`, `scatter_workability`, `bollard_pull_required`, `towline_load`, `sling_tension` | Generic marine operations | Tow route and hook-up sequence with waiting time |
| 8. Cost | `cost_scope_crosscheck`, `cost_escalation_factor` | Cross-check of quoted costs against published ranges; no estimate | CAPEX, OPEX and ABEX estimate of a concept |
| 9. Schedule | none | - | Duration from decision to first oil |
| 10. Field economics | `decline_and_eur`, `bsee_production_lookup` | Decline fit of a history (exponential or harmonic) | Production profile of a new field, cash flow, NPV, IRR |

Table 1. Server tools for each study step, with their limits and the missing parts.

## Functions that could fill each gap

| Gap | Function | Checked reference case | Run time | In the server |
|---|---|---|---|---|
| Extreme Hs, contour | `DM/hydrodynamics/extreme_value.py` `gev_return_level`, `iform_beta`, `iform_contour_hs_tp` | Yes: `DT/unit/hydrodynamics/test_extreme_value.py` pins a return level to 1e-12 | Closed form | Yes, from annual maxima or fitted parameters the user supplies |
| Current profile | `DM/current_loads/profiles.py` `PowerLawProfile`, `slab_profile`, `linear_shear_profile` | Tests in `DT/current_loads/test_current_loads.py`; no published value pinned | Closed form | Yes |
| Water depth | `DM/data_systems/data_procurement/metocean/api_clients/gebco_client.py` | No | Heavy (network or a GEBCO subset) | No; the user supplies the depth |
| Heave period with added mass | `DM/floating_wind/floaters.py` `SemiSubmersible.properties`; PRO-136 (#5465) in work | Identity check and a period band only | Closed form | Yes, once PRO-136 pins a reference case |
| Heave period with risers, wave heave | `DM/drilling_riser/heave_response.py` `waterplane_stiffness`, `heave_period_with_risers`, `wave_heave` | Yes: `DT/drilling_riser/test_heave_response.py` pins 2,880,000 N/m and 12.0 s | Closed form | Yes |
| Response in a sea state | `DM/hydrodynamics/seakeeping.py` `compute_response_spectrum`, `significant_amplitude`, `operability_analysis` | Yes: `DT/hydrodynamics/test_seakeeping_closed_form.py` against a hand integral | Iterative | Yes, with RAOs the user supplies |
| Diffraction RAOs | OrcaWave, AQWA or Capytaine run | Only the OC4 semi fixture `DT/fixtures/solver/L02_OC4_semi_sub.xlsx` | Heavy | No. Stored result: `digitalmodel/atlases/diffraction_library`, which today holds placeholder data (solver version `STUB`) and cannot be served until real runs replace it |
| Mooring system and line loss | `DM/marine_ops/marine_engineering/mooring_analysis/spread_mooring_screen.py` `screen` (PRO-134, digitalmodel #5474, in review) | Yes: a hand-worked symmetric case to 1e-5 and the existing catenary solver to 1e-8 | Iterative (about 6 s in Python for 12 lines and 13 cases) | Yes, as a port; the time must be measured in Node |
| Tensioner travel | `DM/drilling_riser/heave_response.py` `stroke_budget`, `stop_margin`; PRO-137 (#5466) in work | Yes: up 4.75 m, down 9.85 m in `DT/drilling_riser/test_heave_response.py` | Closed form | Yes; drilling riser only until PRO-137 |
| Minimum top tension | `DM/drilling_riser/assembly.py` `minimum_top_tension_16q` | Yes: `DT/drilling_riser/test_assembly.py` | Closed form | Yes |
| Riser code check | `DM/orcaflex/code_check_engine.py` `check_api_rp_2rd` | Verdict and limit tests; hand-checked configurations in `DT/riser_capability/` | Closed form | Yes for given tensions and moments. A riser response needs a solver: stored result `digitalmodel/atlases/code_check` (utilisation against diameter and loads) |
| VIV screen | `DM/orcaflex/viv_screening.py` `viv_screening` | Yes: stability parameter 0.469 in `DT/orcaflex/test_viv_screening.py` | Closed form | Yes |
| Intact stability | `DM/naval_architecture/floating_platform_stability.py` `compute_gm`, `compute_gz_curve`, `check_intact_stability`; PRO-135 (#5464) in work | Yes for GM (11.4 m pinned); the semisubmersible criteria row is an IMO-style table, not the MODU wind-heel area ratio | Closed form | Yes, after PRO-135 states the criteria |
| Damaged stability | `DM/naval_architecture/damage_stability_screening.py` `added_weight_equilibrium`, `damage_gz_analysis`, `evaluate_damage_case` | Yes: `DT/naval_architecture/test_damage_stability_screening.py` pins displacement 8,610 t and heel | Iterative | Yes, with a hydrostatic table the user supplies. Mesh-based flooding (`compartment_flooding.py`) is heavy and stays out |
| Weight budget | `DM/naval_architecture/weight_control.py` `rollup`; `DM/floating_wind/floaters.py` `SemiSubmersible.properties` | Roll-up pinned in `DT/naval_architecture/test_weight_control.py`; no weight estimate from main dimensions | Closed form | Roll-up yes; no estimator exists |
| Waiting time of a sequence | `DM/marine_ops/installation/weather_downtime.py` `HourlyCampaign.simulate` | Constructed cases only | Iterative | Yes, with a short Hs series as `weather_window` takes |
| CAPEX, OPEX | `DM/field_development/capex_estimator.py` `estimate_capex`, `opex_estimator.py` `estimate_opex` | No: band tests only, and the values are unsourced screening values | Closed form | Not until the values carry sources |
| Topsides cost | `DM/field_development/cost_estimation.py` `estimate_topsides_cost` | Yes, with rates the caller cites | Closed form | Yes, with user-supplied cited rates |
| ABEX | `WED/worldenergydata-decommissioning/.../cost_model.py` `DecommissioningCostEstimator` | Aggregation tests only; no semisubmersible asset type | Closed form | No |
| Schedule | `DM/field_development/timeline.py` `schedule_distributions` | Synthetic records only | Closed form | No; it needs project records that the server does not hold |
| Production profile | `DM/field_development/production_profile.py` `generate_production_profile`; `production_schedule.py` | Yes: hand calculations in `DT/field_development/test_production_profile.py` | Closed form | Yes |
| NPV, IRR | `WED/worldenergydata-fdas/.../fdas/api.py` `EconomicsQuery.npv`, `irr`, `mirr`; `DM/field_development/economics.py` `internal_rates_of_return` | Yes: NPV 200.0 in `worldenergydata/tests/unit/fdas/test_financial.py`; IRR 0.28095 in `DT/field_development/test_economics_irr_5235.py` | Closed form | Yes, for a cash flow the user supplies |

Table 2. Candidate functions for each gap, their reference case, run time and fit in the server.

## Gaps in order of use

The order follows the study: what a concept engineer needs first comes first.

1. **Heave period and RAO estimate** of the hull (PRO-136 in work). It feeds stability, risers and operability.
2. **Intact and damaged stability** of a column-stabilised hull (PRO-135 in work).
3. **Weight and displacement budget.** A roll-up exists; an estimate from main dimensions does not.
4. **Mooring offset and line loss** (PRO-134, digitalmodel #5474 in review). It replaces the hand-entered horizontal tension of `mooring_catenary`.
5. **Riser travel at the tensioner and top tension** (PRO-137 in work), then the riser code check on stored atlas results.
6. **Metocean extremes and design wave** from annual maxima the user supplies.
7. **Production profile, cash flow and NPV.** The functions have checked cases; they need a tool.
8. **CAPEX and OPEX estimate**, once the estimator values carry sources.
9. **Schedule**, which needs project records outside the server.

Licensed-solver results (diffraction RAOs, coupled mooring and riser runs) come
in only as stored results. Today the stored diffraction and OrcaFlex libraries
hold placeholder data.

## One run of the chain

`scripts/mcp/feasibility-chain.js` runs the chain once through the server's
`tools/call`, in-process with the handler that serves `/api/mcp`. The public
endpoint was not called from this session. Every input is invented: a
semisubmersible in 1,200 m, a 12 s wave, a 2.5 m Hs limit, a 1.0 m/s current, a
chain line of 2,400 m at 140 kg/m and a 273.1 mm riser pipe.
`tests/js/mcp-feasibility-chain.test.js` repeats it.

| Step | Tool | Result |
|---|---|---|
| Site | `wave_number` | wavelength 224.752 m, deep water |
| Site | `seabed_pressure` | 12.062 MPa |
| Site | `scatter_workability` | operability 61.07 % |
| Mooring | `mooring_catenary` | fairlead tension 2,820.6 kN at H 1,200 kN |
| Risers | `current_drag` | 307.5 N/m |
| Risers | `pipe_burst` | 90.67 MPa |
| Risers | `pipe_collapse` | 81.25 MPa |
| Installation | `weather_window` | workability 65 %, 2 windows long enough |
| Installation | `bollard_pull_required` | 256.12 t |
| Installation | `towline_load` | towline MBL 514 t |
| Installation | `sling_tension` | 1,154.7 kN per leg |
| Cost | `cost_scope_crosscheck` | host tonnes within a published range; risers and project CAPEX without one |
| Cost | `cost_escalation_factor` | factor 1.2614 from 2020 to 2026 |
| Economics | `decline_and_eur` | EUR 44.4 million bbl |

Table 3. Results of the invented chain, rounded here; the script prints the full values.

Values carried by hand from one reply, or one input, into a later call:

1. Water depth minus fairlead depth, 1,180 m, into `mooring_catenary.height_m`. No tool returns the rise.
2. The seabed pressure, 12.062 MPa, into a comparison with `pipe_collapse.collapse_pressure_mpa`. No tool takes both.
3. The Hs limit, 2.5 m, typed again into `weather_window.hs_limit_m` after `scatter_workability`.
4. The current, 1.0 m/s, typed again into `bollard_pull_required.current_speed_m_s` after `current_drag`.
5. The required bollard pull, 256.12 t, 257 t rounded up to a tug, into `towline_load.continuous_bollard_pull_t`.
6. The water depth, 1,200 m, into `cost_scope_crosscheck.water_depth_m`, where it is recorded only.
7. A host weight of 40,000 t, invented, into `cost_scope_crosscheck.quantities.host_tonnes`. No weight tool.
8. The EUR and the escalated amount, which leave the server for an NPV. No economics tool.

The mooring horizontal tension of 1,200 kN was also an engineer's input: no tool
gives it from a pretension or an offset. PRO-134 removes that copy; hull motion,
stability and weight tools would remove items 1 and 7.
