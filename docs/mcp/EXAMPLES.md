# Worked examples for Deckhand

One worked example for each tool: a prompt to type, the `tools/call` arguments the assistant should send, and the result the server returns. Install the server first with [INSTALL.md](INSTALL.md).

Each tool has its own page in [tools/](tools/), named after the tool, for example [tools/pipe_burst.md](tools/pipe_burst.md). The page gives the tool's inputs and limits, then the example.

The numbers are the first reference case of each tool in `tests/js/fixtures/mcp-golden/<tool>.json`, shown unrounded. `tests/js/mcp-examples.test.js` fails if a number on a tool page differs from that file or if a tool has no page. The reply also carries the method, references, assumptions, validity range and an empty review block ([REVIEW.md](REVIEW.md)), which are not repeated here.

Every reply shows this notice: "Screening result. Verify with a qualified engineer before use."

Each successful reply also carries a [sensitivity line](SENSITIVITY.md). Sweep percentages describe a named example. They do not predict how the result will change for the inputs in the worked example.

## Values at a limit, and units

A value within 1e-9 (relative) of its limit counts as at the limit, so rounding in the arithmetic does not turn a PASS into a FAIL. A value beyond the limit by 1e-6 (relative) fails. Every reply states this in `method.limit_comparison`.

When an input is outside the ordinary range for its quantity, the reply opens with a warning that names the field, the unit it is read in, the value as read and the ordinary range. The numbers are still calculated from the value as entered. A passing verdict is then withheld: `pass_fail` becomes `CHECK_UNITS`, and a true-or-false verdict becomes null. A FAIL stays a FAIL. The ranges are listed in `validity_range`.

Some values outside the ordinary range can be real: small fatigue stresses, a slack mooring line, a flat sling leg or a low pressure. The warning is then a question, such as "Is the list in ksi?", and gives the result for both readings. A pass that holds in both readings is not withheld.

When an input is refused, the refusal names the input, the value received with its unit, what is allowed and the next step. When a pipe dimension, a sling angle or a mooring length is also outside its ordinary range, the refusal names the likely unit slip and its conversion.

Some checks compare inputs with each other, because a value in the wrong unit can still have an ordinary size:

| Tool | Comparison that gives `CHECK_UNITS` or null |
|---|---|
| `sn_fatigue_life` | A stress range below 1 MPa more than 10 times smaller than the next one, or out of order until it is read in GPa |
| `stability_weight` | Lift more than 10 times the horizontal load, horizontal load more than 100 times the lift, or loads that use less than 1 % of the sliding resistance |
| `pipe_combined_loading` | Tension below 0.2 % of the yield tension, where the same number in MN would fail |
| `weather_window` | A workability target of 1 percent or less, which is the size of a fraction |
| `towline_load` | Breaking load more than 10 times the bollard pull |
| `pipe_burst`, `pipe_pressure_containment_dnv`, `pipe_combined_loading` | Pressure of up to 15 MPa that uses less than 20 % of the limit, where the same number in ksi would fail. If it passes in ksi too, the reply carries the warning only |
| `mooring_catenary` (warning only) | Tension below 2 % of the breaking load of studless chain of the same weight, which is the size of a tension in tonnes-force |
| `cost_scope_crosscheck` (warning only) | A USD quote per unit of quantity more than 20 times outside the published figures |
| `pipe_wall_thickness` (warning only) | A diameter that is a whole even number from 22 to 60, which is a pipe size in inches. A design pressure between 2 MPa (Class 150) and 4 MPa, which could be in ksi |

Table: comparisons between inputs. The limits are screening limits of these tools, not limits of a standard.

Some values are ordinary in two units. Water 2 m deep is ordinary near shore, and 2 km is ordinary offshore. The verdict is then given, and the first assumption states both readings, for example "water_depth_m is read as 2 m. If 2 km was meant, enter 2000: the verdict is then not a pass." This covers water depths of 1 to 4 m, operations of up to 3 h that could be days, a bending strain of 0.01 to 0.03 percent that could be a fraction, a horizontal load in `stability_weight` with no lift, and in `casing_kick_tolerance` margins and kick intensities up to 0.2 ppg that could be specific gravity and minimum volumes up to 16 bbl that could be m³.

Every calculation repeats each number given, with its unit, in `assumptions`, for example "horizontal_peak_n_per_m read as 2 N/m". Compare them with the source. A value inside the ordinary range can still be in the wrong unit, and the tools cannot detect that. `cost_escalation_factor` gives no unit warning, because a cost has no physical limit; it states the amount as it was read.

## Edition of each standard

To calculate with the values of an edition that we do not have, see [CODE_VALUES.md](CODE_VALUES.md).

When a calculation uses an API, ASME, DNV, PIANC or other standard, the reply carries `method.edition_basis` in one of two forms: "Follows <standard> <edition>. A later edition (<edition>) exists and was not checked." or "The edition was not established. Do not cite a clause from this result without checking it." The first form is used only where a named record shows that the clause was checked against that edition; the tool module names the record. Every other tool uses the second form. `tests/js/mcp-edition-basis.test.js` fails if a tool that cites a standard has no `edition_basis` or if this table differs from the tools.

| Tool | Standard and edition named in `citations` | `edition_basis` |
|---|---|---|
| `sn_fatigue_life` | DNV-RP-C203, 2011-10 | Follows DNV-RP-C203 2011-10. A later edition (2024-10, amended 2025-10) exists and was not checked. |
| `code_values_needed` | Those of the calculation named, here DNV-RP-C203, 2011-10 | Follows DNV-RP-C203 2011-10. A later edition (2024-10, amended 2025-10) exists and was not checked. |
| `weather_window` | DNVGL-ST-N001, 2016-06 | The edition was not established. Do not cite a clause from this result without checking it. |
| `cathodic_protection_anode_design` | DNV-RP-B401, the edition chosen in `b401_edition` (2010-10, amended 2011-04, in the example) | Follows DNV-RP-B401 2010-10, amended 2011-04. A later edition (2021-05) exists and was not checked. |
| `pipe_burst` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `submerged_pipe_weight` | DNV-RP-F109, 2010-10, amended 2011-11 | Follows DNV-RP-F109 2010-10, amended 2011-11. A later edition (2021-05, amended 2025-09) exists and was not checked. |
| `stability_weight` | DNV-RP-F109, 2010-10, amended 2011-11 | Follows DNV-RP-F109 2010-10, amended 2011-11. A later edition (2021-05, amended 2025-09) exists and was not checked. |
| `pipe_collapse` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `corrosion_capacity` | DNV-RP-F101, 2010-10 | Follows DNV-RP-F101 2010-10. A later edition (2019-09, amended 2025-09) exists and was not checked. |
| `propagating_buckle` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `pipeline_wall_check` | DNV-OS-F101, 2013-10, API RP 1111, 2009, and DNV-RP-F109, 2010-10, through its four steps | Follows DNV-OS-F101 2013-10; API RP 1111 2009; DNV-RP-F109 2010-10, amended 2011-11. A later edition (DNV-ST-F101 2021-08, amended 2021-12; 5th edition, September 2015, reaffirmed April 2026; 2021-05, amended 2025-09) exists and was not checked. |
| `current_drag` | DNV-RP-C205, 2010-10 for `roughness_ratio` only. With `drag_coefficient`, the reply says “Caller-supplied Cd. The DNV-RP-C205 coefficient clause was not applied.” | Follows DNV-RP-C205 2010-10. A later edition (2025-04, amended 2026-03) exists and was not checked. |
| `tank_sloshing_period` | API STD 650, 11th edition, 2007 | Follows API STD 650 11th edition, 2007. A later edition (14th edition, August 2025) exists and was not checked. |
| `bollard_pull_required` | DNV-RP-H103, 2011-04, and DNV-OS-C301, 2011-04 | The edition was not established. Do not cite a clause from this result without checking it. |
| `box_hydro_coefficients` | DNV-RP-H103, 2011-04 | The edition was not established. Do not cite a clause from this result without checking it. |
| `buried_pipe_cover_screen` | DNV-RP-F109, 2010-10 (in `references`) | The edition was not established. Do not cite a clause from this result without checking it. |
| `lateral_pile_response` | API RP 2A-WSD, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `line_sizing` | API RP 14E, 1991 (in `references`) | The edition was not established. Do not cite a clause from this result without checking it. |
| `mudmat_bearing_capacity` | DNV-RP-C212, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `mudmat_vhm_capacity` | DNV-RP-C212, no edition, and API RP 2GEO, 2011 | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_embedment` | DNV-RP-F114, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `seabed_penetration_resistance` | Randolph and Quiggin (2009), OMAE2009-79259 (conference paper) | The edition was not established. Do not cite a clause from this result without checking it. |
| `pile_axial_capacity_clay` | API RP 2GEO, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `pile_axial_load_displacement` | API RP 2GEO, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_bending_external_pressure` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `pipe_combined_loading` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `towline_load` | Noble Denton 0030/ND, 2016-06 (Rev 6.1), and DNV-ST-N001, 2023-12 | Follows Noble Denton 0030/ND Rev 6.1, 2016-06. A later edition (DNV-ST-N001 2023-12) exists and was not checked. |
| `pipe_pressure_containment_dnv` | DNV-OS-F101, 2013-10, and DNV-ST-F101, no edition | Follows DNV-OS-F101 2013-10. A later edition (DNV-ST-F101 2021-08, amended 2021-12) exists and was not checked. |
| `slay_strain` | API RP 1111, 2009 | Follows API RP 1111 2009. A later edition (5th edition, September 2015, reaffirmed April 2026) exists and was not checked. |
| `pipe_wall_thickness` | ASME B31.1, B31.3, B31.4 and B31.8, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `berthing_energy` | PIANC WG33, 2002 | The edition was not established. Do not cite a clause from this result without checking it. |
| `riser_viv_screen` | DNV-RP-C205, 2010-10; DNV-RP-F105, 2017; DNV-RP-C203, 2011-10 | The edition was not established. Do not cite a clause from this result without checking it. |
| `riser_top_tension` | ABS Guidance Notes on Drilling Riser Analysis, 2017; API RP 16Q, 1993 | The edition was not established. Do not cite a clause from this result without checking it. |
| `ttr_static_screen` | API STD 2RD, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `weld_preheat` | EN 1011-2:2001 Annex C method B, values from secondary sources | The edition was not established. Do not cite a clause from this result without checking it. |
| `tug_push_alongside` | No standard clause; coefficients and push fraction are inputs | The edition was not established. Do not cite a clause from this result without checking it. |
| `suction_caisson_installation` | DNV-RP-E303, October 2005 | The edition was not established. Do not cite a clause from this result without checking it. |
| `equipment_support_load_screen` | ASCE 7-16; AISC 360-16 | The edition was not established. Do not cite a clause from this result without checking it. |

Table: `method.edition_basis` by tool, last updated 26 Dec 2026. An edition named in `citations` records the clause numbering the tool uses. It does not show that a later edition gives the same clause or value.

The table shows the line for the worked example. These tools use the second form for some inputs:

- `slay_strain` with the radii alone. The strains are geometry and no clause is used.
- `cathodic_protection_anode_design` with `b401_edition` 2017 or 2021. The resistance formulas and depletion clauses were read in the 2005 and 2010 editions only.

The publisher's current edition of each cited standard, from `mcp-server/editions.js`. It shows what is in force. It does not show that a tool follows that edition.

| Standard | Current edition on the publisher's page | Page and date checked |
|---|---|---|
| API RP 1111 | 5th edition, September 2015, reaffirmed April 2026 | [page](https://www.apiwebstore.org/standards/1111), 2026-12-19 |
| API RP 2GEO | 2nd edition, August 2026 | [page](https://www.apiwebstore.org/standards/2GEO), 2026-12-19 |
| API STD 650 | 14th edition, August 2025 | [page](https://www.apiwebstore.org/standards/650), 2026-12-19 |
| ASME B31.1 | 2026 | [page](https://www.asme.org/codes-standards/find-codes-standards/b31-1-power-piping), 2026-12-19 |
| ASME B31.3 | 2024 | [page](https://www.asme.org/codes-standards/find-codes-standards/b31-3-process-piping), 2026-12-19 |
| ASME B31.4 | 2025 | [page](https://www.asme.org/codes-standards/find-codes-standards/b31-4-pipeline-transportation-systems-liquids-slurries), 2026-12-19 |
| ASME B31.8 | 2025 | [page](https://www.asme.org/codes-standards/find-codes-standards/b31-8-gas-transmission-distribution-piping-systems), 2026-12-19 |
| DNV-OS-C301 | later edition not checked | no publisher page could be read |
| DNV-RP-B401 | 2021-05 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-b401-cathodic-protection-design/), 2026-12-19 |
| DNV-RP-C203 | 2024-10, amended 2025-10 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-c203-fatigue-design-of-offshore-steel-structures/), 2026-12-19 |
| DNV-RP-C205 | 2025-04, amended 2026-03 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-c205-environmental-conditions-and-environmental-loads/), 2026-12-19 |
| DNV-RP-C212 | 2026-09 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-c212-offshore-soil-mechanics-and-geotechnical-engineering/), 2026-12-19 |
| DNV-RP-F101 | 2019-09, amended 2025-09 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-f101-corroded-pipelines/), 2026-12-19 |
| DNV-RP-F109 | 2021-05, amended 2025-09 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-rp-f109-on-bottom-stability-design-of-submarine-pipelines/), 2026-12-19 |
| DNV-RP-H103 | later edition not checked | no publisher page could be read |
| DNV-ST-F101 | 2021-08, amended 2021-12 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-st-f101-submarine-pipeline-systems/), 2026-12-19 |
| DNV-ST-N001 | 2023-12 | [page](https://www.dnv.com/energy/standards-guidelines/dnv-st-n001-marine-operations-and-marine-warranty/), 2026-12-19 |
| PIANC WG33 | later edition not checked | no publisher page could be read |
