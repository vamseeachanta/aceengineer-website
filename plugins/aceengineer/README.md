# Deckhand by AceEngineer

This plugin connects Claude Code to Deckhand, a public, read-only MCP server at

    https://www.aceengineer.com/api/mcp

The tools cover offshore, pipeline, mooring, fatigue, cost and production screening. The
current list, with what each tool computes and its standard, is on https://www.aceengineer.com/mcp/
and in `docs/mcp/tools/` in this repository. Each successful tool result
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

[Terms of use](https://www.aceengineer.com/mcp/terms/) · [support@aceengineer.com](mailto:support@aceengineer.com)
