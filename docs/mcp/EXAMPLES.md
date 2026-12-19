# Worked examples for the AceEngineer MCP tools

One worked example for each tool: a prompt to type, the `tools/call` arguments the assistant should send, and the result the server returns. Install the server first with [INSTALL.md](INSTALL.md).

Each tool has its own page in [tools/](tools/), named after the tool, for example [tools/pipe_burst.md](tools/pipe_burst.md). The page gives the tool's inputs and limits, then the example.

The numbers are the first reference case of each tool in `tests/js/fixtures/mcp-golden/<tool>.json`, shown unrounded. `tests/js/mcp-examples.test.js` fails if a number on a tool page differs from that file or if a tool has no page. The reply also carries the method, references, assumptions and validity range, which are not repeated here.

Every reply shows this notice: "Screening result. Verify with a qualified engineer before use."
