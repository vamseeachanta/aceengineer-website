# AceEngineer plugin for Claude Code

Connects Claude Code to the public, read-only AceEngineer MCP server:

    https://www.aceengineer.com/api/mcp

The nineteen tools are `sn_fatigue_life` (DNV-RP-C203), `weather_window`, `cathodic_protection_anode_design`
(DNV-RP-B401), `decline_and_eur` (Arps), `bsee_production_lookup` (BSEE OGOR-A),
`pipe_burst` (unfactored burst pressure, API RP 1111), `pipe_collapse`
(unfactored collapse pressure without ovality, API RP 1111 Equation (10)), `propagating_buckle`
(unfactored propagating buckle pressure and transition water depth, API RP 1111 Section 4.3.2), `corrosion_capacity`
(remaining burst capacity in psi for one corrosion defect, DNV-RP-F101 Part B), `submerged_pipe_weight`
(net downward weight in N/m, DNV-RP-F109), `morison_pipe_loads` (instantaneous drag,
inertia, total horizontal force and lift in N/m), `mooring_catenary`
(reach, fairlead tension and angle, LibreTexts §19.3), `scatter_workability`
(percentage of wave occurrences within the Hs limit for each Tp), `stability_weight`
(required submerged weight for static stability in N/m, DNV-RP-F109 §3.6.2),
`sling_tension` (two-leg tension and reactions in kN for a centered static load),
`current_drag` (steady current drag in N/m, with Cd supplied or from DNV-RP-C205 roughness),
`tank_sloshing_period` (first-mode sloshing period of a vertical cylindrical tank, API 650 Annex E),
`wind_lcoe` (levelised cost of wind energy in USD/MWh by the fixed charge rate method, from supplied prices) and
`cost_escalation_factor` (USD amounts restated between money years with BLS oil and gas producer price indices). Each successful tool result
carries its method, references, assumptions, validity range and the notice "Screening result.
Verify with a qualified engineer before use."

## Install in Claude Code

Run both commands inside a Claude Code session.

    /plugin marketplace add vamseeachanta/aceengineer-website
    /plugin install aceengineer@aceengineer

Alternatively, run this command in a terminal to add the server across your projects.
Omit `--scope user` to keep it local to the current project.

    claude mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp

## OpenAI Codex CLI

Add the lines from `codex-config.toml` to your existing `~/.codex/config.toml`, or run the command in a terminal.

    codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp

Install steps for every client (claude.ai, Claude Desktop, Gemini CLI, generic clients):
https://github.com/vamseeachanta/aceengineer-website/blob/main/docs/mcp/INSTALL.md

Example prompts: https://www.aceengineer.com/mcp/

Privacy: https://www.aceengineer.com/mcp/#privacy
