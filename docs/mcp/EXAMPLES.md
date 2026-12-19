# Worked examples for the AceEngineer MCP tools

One worked example for each tool: a prompt to type, the `tools/call` arguments the assistant should send, and the result the server returns. Install the server first with [INSTALL.md](INSTALL.md).

Each tool has its own page in [tools/](tools/), named after the tool, for example [tools/pipe_burst.md](tools/pipe_burst.md). The page gives the tool's inputs and limits, then the example.

The numbers are the first reference case of each tool in `tests/js/fixtures/mcp-golden/<tool>.json`, shown unrounded. `tests/js/mcp-examples.test.js` fails if a number on a tool page differs from that file or if a tool has no page. The reply also carries the method, references, assumptions and validity range, which are not repeated here.

Every reply shows this notice: "Screening result. Verify with a qualified engineer before use."

## Edition of each standard

Each reply from a tool that cites an API or DNV standard carries `method.edition_basis` in one of two forms: "Follows <standard> <edition>. A later edition (<edition>) exists and was not checked." or "The edition was not established. Do not cite a clause from this result without checking it." The first form is used only where the clause was checked against that edition, the record of the check is named, and the later edition was read on the publisher's page. On 19 Dec 2026 no publisher page could be read, so every tool uses the second form. `tests/js/mcp-edition-basis.test.js` fails if a tool that cites API or DNV has no `edition_basis` or if this table differs from the tools.

| Tool | Standard and edition named in `citations` | `edition_basis` |
|---|---|---|
| `sn_fatigue_life` | DNV-RP-C203, 2011-10 | The edition was not established. Do not cite a clause from this result without checking it. |
| `weather_window` | DNVGL-ST-N001, 2016-06 | The edition was not established. Do not cite a clause from this result without checking it. |
| `cathodic_protection_anode_design` | DNV-RP-B401, the edition chosen in `b401_edition` (2010-10, amended 2011-04, in the example) | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_burst` | API RP 1111, 2009, as a comparison reference only | The edition was not established. Do not cite a clause from this result without checking it. |
| `submerged_pipe_weight` | DNV-RP-F109, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `stability_weight` | DNV-RP-F109, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_collapse` | API RP 1111, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `corrosion_capacity` | DNV-RP-F101, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `propagating_buckle` | API RP 1111, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `current_drag` | DNV-RP-C205, 2010-10 | The edition was not established. Do not cite a clause from this result without checking it. |
| `tank_sloshing_period` | API STD 650, 11th edition, 2007 | The edition was not established. Do not cite a clause from this result without checking it. |
| `bollard_pull_required` | DNV-RP-H103, 2011-04, and DNV-OS-C301, 2012 | The edition was not established. Do not cite a clause from this result without checking it. |
| `mudmat_bearing_capacity` | DNV-RP-C212, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `pile_axial_capacity_clay` | API RP 2GEO, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_bending_external_pressure` | API RP 1111, 2009 | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_combined_loading` | API RP 1111, 2009 | The edition was not established. Do not cite a clause from this result without checking it. |
| `towline_load` | DNV-ST-N001, 2023 | The edition was not established. Do not cite a clause from this result without checking it. |
| `pipe_pressure_containment_dnv` | DNV-ST-F101, no edition | The edition was not established. Do not cite a clause from this result without checking it. |
| `slay_strain` | API RP 1111, no edition | The edition was not established. Do not cite a clause from this result without checking it. |

Table: `method.edition_basis` by tool on 19 Dec 2026. An edition named in `citations` records the clause numbering the tool uses. It does not show that a later edition gives the same clause or value.
