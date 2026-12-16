# Offshore wind farms: article series plan

Owner brief, 16 Dec 2026: start the LinkedIn and website series on wind
farms, built on the work already in the ecosystem. Plan drafted 15 Dec 2026
for owner review.

Each part is a report-style blog article in `content/blog/` with a LinkedIn
brief at the end, one part a week from January 2027. Every part reuses a
`digitalmodel` module or an existing article, uses public data only, and
states where the tools stop. Generic only: no client names, job numbers or
vessel names.

## Parts

| # | Week of | Title (working) | Question it answers | Reuses (digitalmodel path, blog slug, site tool) | Public data | Readiness |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 Jan 2027 | Offshore wind farms: what goes in, what it costs and what limits them | What is a farm made of, what does each part cost per MW, and why did 2023 to 2025 projects stall? | `floating_wind/economics.py` (`CapexBreakdown`); `field_development/layout_model.py`; style of the LNG megaproject article (`lng-export-terminals-megaproject-cost-and-constraints`, draft) | NREL Cost of Wind Energy Review and ATB, IRENA, BVG Associates guide, DOE market report, IEA, company and government releases | Written: `offshore-wind-farms-what-goes-in-cost-and-limits` (draft) |
| 2 | 11 Jan | Monopiles and jackets: choosing a fixed foundation by water depth and seabed | When does a monopile stop being the answer, and what do pile capacity, drivability and scour say? | `geotechnical/piles.py`, `geotechnical/pile_drivability.py`, `geotechnical/py_curves.py`, `geotechnical/scour.py`; `solvers/orcaflex/fixed_bottom_workflow.py` and `docs/domains/orcaflex/wind/fixed-bottom-worked-example/`; `docs/domains/geotechnical-scour-screening.html` | DOE market report foundation counts, BVG guide, BOEM construction and operations plans | Can write now. Lateral monopile design (PISA) is not in the tools: say so |
| 3 | 18 Jan | Floating wind mooring against water depth: catenary, taut and TLP | Which mooring family suits which depth, and what does each cost in line length, footprint and anchor load? | `subsea/mooring_analysis/catenary.py`, `floating_wind/fowt_static_checks.py`, `orcaflex/mooring_design_fowt.py` (`MooringType`), `floating_wind/floaters.py`; blog `catenary-mooring-line-by-hand` (draft); `content/outreach/fowt-mooring-screening.html`; calculator `mooring-fatigue`; MCP `mooring_catenary` | IEA 15 MW reference floater and mooring (public), NREL floating cost data | Needs a tool first: mooring type selector by depth (digitalmodel road map `docs/domains/wind/roadmaps/floating-mooring-type-selector.md`) |
| 4 | 25 Jan | Anchors and suction caissons for wind | Drag anchor, driven pile or suction caisson: what holds a floating or jacket foundation down in clay and sand? | `geotechnical/anchors.py` (`drag_anchor_capacity`, `suction_anchor_capacity`, `check_anchor_fos`), `geotechnical/piles.py`; `digitalmodel/docs/domains/wind/sunction_bucket.md` | Published anchor test cases already used in `tests/geotechnical/test_anchor_published_checks.py`; BOEM documents | Can write now |
| 5 | 1 Feb | Dynamic inter-array cables for floating wind | How far can the floater move before the dynamic cable bends too tight, and where do VIV and fatigue bite? | `orcaflex/mooring_design_fowt.py` (watch circle against cable bend radius), `viv_screening/`, `subsea/viv_analysis/`, `riser_fatigue/`; blogs `vortex-induced-vibration-screening-risers-free-spans` and `screening-thousands-of-riser-load-cases` (drafts) | DNV-RP-0360 (cited, not reproduced), public cable data sheets | Can write now |
| 6 | 8 Feb | Installation weather windows for wind farms | How many days a month can a turbine or monopile be installed, and what does waiting on weather cost? | `weather_window/workflow.py`, `marine_ops/operation_envelope.py`; MCP `weather_window` and `scatter_workability`; blogs `mudmat-installation-weather-windows`, `workability-from-a-wave-scatter-diagram` (draft) | Public hindcast or buoy data (NOAA NDBC, Copernicus), DOE vessel data | Can write now |
| 7 | 15 Feb | Fatigue of welded details in wind foundations | Which welded detail governs a monopile or jacket, and how do S-N curves and crack growth set inspection? | `fatigue/sn_curves.py`, `fatigue/sn_library.py`, `fatigue/scf_library.py`, `fatigue/crack_growth.py`, `fatigue/weld_classification.py`; blogs `sn-curves-stress-concentration-girth-weld-fatigue`, `fracture-mechanics-fundamentals`; calculators `fatigue-sn-curve`, `fatigue-life-calculator`; MCP `sn_fatigue_life` | DNV-RP-C203 (cited), public monopile fatigue papers | Can write now |
| 8 | 22 Feb | Corrosion and cathodic protection of wind foundations | How many anodes does a monopile need, and what changes inside an air-tight or flooded pile? | `cathodic_protection/marine_structure_cp.py`, `infrastructure/base_solvers/hydrodynamics/cp_DNV_RP_B401_2021.py`; blog `anode-design-for-offshore-assets`; MCP `anode_design` | DNV-RP-B401 (cited), public papers on monopile internal corrosion | Can write now |
| 9 | 1 Mar | What floating wind costs: a levelised cost walk-through | Where does a floating farm's cost per MWh come from, and which levers move it most? | `floating_wind/economics.py` (public Wood and ORE Catapult base case), `floating_wind/sweep.py`, `floating_wind/tradespace_economics.py`; blog `npv-analysis-deepwater-field-development` | NREL Cost of Wind Energy Review (floating reference), ORE Catapult cost reduction pathways | Can write now |
| 10 | 8 Mar | Turbine and tower loads in brief: where the tools stop | What sets tower and foundation loads, and which parts need an aero-servo-elastic code that the ecosystem does not have? | `floating_wind/iea15_*.py`, `floating_wind/fowt_flexible_body.py`, `marine_ops/fowt_quasi_static/` | IEA 15 MW reference turbine report, IEC 61400-3 (cited) | Can write now, as a scoping article |
| 11 | 15 Mar | Decommissioning and repowering | What happens to a farm after 25 to 30 years: remove, leave in place or repower, and at what cost? | `floating_wind/economics.py` (DECOMEX line), `field_development/economics.py` (decommissioning cost) | BOEM decommissioning rules (30 CFR 585), UK decommissioning guidance, public repowering cases | Can write now (research led, no new tool) |

Table 1. Series parts in publishing order, one a week from the week of
4 January 2027.

## Notes

- Part 3 is the only part blocked on a tool. The selector is a road map entry
  only; if it is not built by mid-January, swap parts 3 and 4.
- Paths are relative to the `digitalmodel` repository `src/digitalmodel/`
  unless they start with `docs/` or `tests/`. Slugs marked "draft" sit on
  unmerged desk branches; link them only after they are published.
- Each part repeats the series box from part 1 and updates it as parts go
  live.
