# AceEngineer plugin for Claude Code

Connects Claude Code to the public, read-only AceEngineer MCP server:

    https://www.aceengineer.com/api/mcp

Tools: `sn_fatigue_life` (DNV-RP-C203), `weather_window`, `cathodic_protection_anode_design`
(DNV-RP-B401), `decline_and_eur` (Arps) and `bsee_production_lookup` (BSEE OGOR-A). Each answer
carries its method, references, assumptions, validity range and the notice "Screening result.
Verify with a qualified engineer before use."

## Install in Claude Code

    /plugin marketplace add vamseeachanta/aceengineer-website
    /plugin install aceengineer@aceengineer

Without the plugin, one command adds the same server:

    claude mcp add --transport http aceengineer https://www.aceengineer.com/api/mcp

## OpenAI Codex CLI

Copy `codex-config.toml` from this folder into `~/.codex/config.toml`, or run:

    codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp

Other clients (claude.ai, ChatGPT) and example prompts: https://www.aceengineer.com/mcp/

Privacy: https://www.aceengineer.com/mcp/#privacy
