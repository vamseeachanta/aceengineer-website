# Public read-only MCP server

Endpoint: `https://www.aceengineer.com/api/mcp` (Vercel function `api/mcp.js`).
Public page with client set-up: `content/mcp/index.html` (https://www.aceengineer.com/mcp/).

- Transport: MCP Streamable HTTP, stateless. POST one JSON-RPC message, get one
  `application/json` reply. GET and DELETE answer 405 with a short JSON description;
  OPTIONS answers 204 with CORS headers. No sessions, no server-sent events.
- Protocol versions: 2026-07-28 (per-request `_meta`, `server/discover`) and the legacy
  `initialize` handshake for 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.
- Tools (read-only, public methods and public data only): `sn_fatigue_life`,
  `weather_window`, `cathodic_protection_anode_design`, `decline_and_eur`,
  `bsee_production_lookup`. Each is a JS port of digitalmodel functions, listed in
  `ported_from` in its module; `tests/js/fixtures/mcp-golden.json` holds reference values
  computed by those Python functions, and `tests/js/mcp-server.test.js` checks the port
  against them to 1e-9 relative.
- Inputs: checked against the published JSON Schema (`validate.js`) and each tool's cross
  checks. Out-of-range values are refused, never clipped. Error text names the field and
  rule, never the value, and never includes a stack trace.
- Limits: 64 KiB request body; a per-instance ceiling of 300 tool calls a minute.
- Logs: one line per tool call with tool name, sha256 of the inputs, duration and status.
- Data: `data/bsee_annual_production.csv`, summed from BSEE OGOR-A files listed with their
  sha256 and retrieval dates in `data/bsee_annual_production.json`. The table is checked
  against its recorded sha256 when first loaded. No outbound calls are made.
- Dependencies: none beyond Node's standard library.

Run the tests: `npx jest --selectProjects mcp-server`.
