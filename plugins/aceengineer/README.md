# Deckhand

Use Deckhand by AceEngineer to screen offshore and pipeline calculations. The
plugin connects to a read-only server over Streamable HTTP. It needs no sign-in
or API key. Supply the units and the reference direction for each angle. Check
the method, assumptions, warnings and validity range in the result. Use public
inputs and verify each result with a qualified engineer before use.

## Connect

Choose one route per client. The remote endpoint is
`https://www.aceengineer.com/api/mcp`.

- In Claude Code, run `/plugin marketplace add https://raw.githubusercontent.com/vamseeachanta/aceengineer-website/main/.claude-plugin/marketplace.json`
  and then `/plugin install aceengineer@aceengineer`.
- In ChatGPT, add the URL as a custom MCP server with no authentication.
  In Codex, run `codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp`.
- In Antigravity CLI, run `agy mcp add --type http aceengineer https://www.aceengineer.com/api/mcp`.
  For Gemini CLI, use `gemini mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp`.

If you have the Google package, open a terminal in its root. Use
`agy plugin install .` for Antigravity or `gemini extensions install .` for
Gemini CLI. Skip the direct command above when installing a package.

## Check a result

Ask Deckhand to find the free growth of a 1000 m pipe heated by 50 °C with
an expansion coefficient of 0.000012 per °C. The expected increase is 600 mm.

See the [installation guide](https://github.com/vamseeachanta/aceengineer-website/blob/main/docs/mcp/INSTALL.md),
[tool list](https://www.aceengineer.com/mcp/) and
[privacy notice](https://www.aceengineer.com/mcp/#privacy).

[Terms of use](https://www.aceengineer.com/mcp/terms/) · [support@aceengineer.com](mailto:support@aceengineer.com)
