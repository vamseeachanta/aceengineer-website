# Deckhand

Deckhand is a public, read-only MCP server for engineering screening.
[Connector setup](../docs/mcp/INSTALL.md) · [Terms of use](https://www.aceengineer.com/mcp/terms/) · [support@aceengineer.com](mailto:support@aceengineer.com)

Endpoint: `https://www.aceengineer.com/api/mcp` (Vercel function `api/mcp.js`).
Public page with client set-up: `content/mcp/index.html` (https://www.aceengineer.com/mcp/).

- Transport: MCP Streamable HTTP, stateless. POST one JSON-RPC message, get one
  `application/json` reply. GET and DELETE answer 405 with a short JSON description;
  OPTIONS answers 204 with CORS headers. No sessions, no server-sent events.
- Protocol versions: 2026-07-28 (per-request `_meta`, `server/discover`) and the legacy
  `initialize` handshake for 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.
- Tools: one module per tool in `tools/`. The server loads every module there that exports
  `name` and `compute` (`catalog.js`). The modules supply `tools/list` and the tool tables on the /mcp page.
  The instructions give shared rules once.
  Each tool's inputs, limits and worked example are in `docs/mcp/tools/<tool>.md`.
  Calculators adapt digitalmodel functions, or worldenergydata functions where the tool sets
  `portedPackage: 'worldenergydata'`; each names its function in `portedFrom`.
  The BSEE tool reads a bundled snapshot.
  Reference cases and the basis for intentional differences from the ports are in
  `tests/js/fixtures/mcp-golden/<tool>.json`.
  Numerical comparisons use a relative tolerance of 10⁻⁹.
  The parity suite in `scripts/mcp-parity/README.md` compares each ported tool with
  digitalmodel main on every pull request (`npm run test:mcp-parity`).
- Every successful reply includes a [sensitivity line](../docs/mcp/SENSITIVITY.md).
  `sensitivity.js` reads the bundled `data/sensitivity.json` before the review digest
  is computed. Rebuild the file with `scripts/mcp/build_sensitivity.py`.
- Inputs: checked against the published JSON Schema (`validate.js`) and each tool's cross
  checks. Before that, `coerce.js` reads a text that is exactly a plain number ("7850", " 7.85e3 ") as that number
  where the schema expects only a number, "true"/"false" where it expects only true or false, and a list or object
  written as JSON text where it expects only that. A field that takes text keeps it. "10 inch", "1,000", "NaN",
  "Infinity", hex and "" stay text and are refused. The result is the same as for the number; the reply's `_meta`
  lists the converted fields under `com.aceengineer/text_read_as_values`.
  Results passed back to `write_report` are not converted: they must stay exactly as returned, and a changed one is
  refused by its `input_hash`. Out-of-range values are refused, never
  clipped. A refusal names the input, the value received, what is allowed with its unit and the next step (#431), so that the caller can correct
  the call. A long text is described by its length, not repeated; nothing in `code_values` is repeated;
  no refusal includes a stack trace, a path or an internal name. Refusal text is never logged.
- Review block: every successful result ends with `review`, always `provisional` and with empty reviewer, date, decision
  and change. `digest.js` hashes the rest of the result for it. The server has no code path that sets another status and
  stores nothing. `scripts/mcp-review.js` records and checks a decision on the user's computer (`docs/mcp/REVIEW.md`).
- Values at a limit: `limits.js` holds the one comparison (relative tolerance 1e-9) for every verdict and
  inclusive range check. Do not write `<=` against a limit in a tool. A switch between two formulas, such as
  D/t = 15, is not a limit and follows digitalmodel exactly.
- Units: `unit-check.js` warns when an input is outside the ordinary range for its quantity and withholds a
  passing verdict. Each tool declares its ranges in `unitChecks`, with the source or physical argument in
  `basis`, and its verdict fields in `verdicts`. Prefer a `relation` between inputs to a narrower range: a load
  against the other load, the weight or the pipe capacity sees a slip that leaves the value in its range.
  Ordinary engineering values must pass without a warning. Where a value is ordinary in two units, use
  `otherReading`: the reply states both readings in `assumptions` and withholds nothing. Where a value outside the
  range can be real, word the warning as a question and give the result for both readings (`hint` as a function);
  `holds` keeps a pass that is the same in both. A check with a `rule` also adds the unit to a refusal. Every reply
  repeats every number given, with the unit in the square brackets of its schema description, so each numeric input
  needs one (`[dimensionless]` for a plain number).
- List size: each tool's entry in `tools/list` stays within its own limit, the larger of 1,300 characters and its
  skeleton + 250, judged by its own entry and never by what the other tools use. The skeleton is the entry with every
  title and description emptied: its JSON rules and input names, which no wording can shorten. A tool with few inputs
  has 1,300; one with many inputs gets 250 characters of text on top of its rules. The limit is at most 1,800, even when
  the skeleton + 250 is larger; a tool that cannot fit within 1,800 must be split. Tools that were above their own limit when this rule began are named in
  `EXCEPTIONS` with their size then; they may not grow, a smaller size lowers their number, and the list only shrinks. The whole reply plus
  instructions stays within the sum of the per-tool limits, one separator per tool and a fixed allowance for the
  wrapper and instructions, so a new tool within its own limit always passes and edits no limit.
  `tests/mcp-acceptance/list-limit.js` holds the rule; `node tests/mcp-acceptance/discovery.js` prints it with the
  current sizes and names what to shorten.
  Discovery uses the catalogue label for the tool title. A module may supply a shorter `listTitle`
  or `listDescription`. Use a field `title` to shorten a label while keeping its units and defaults.
  Validation, the catalogue and input echoes still use the full descriptions. Within each tool,
  local JSON Schema anchors share identical fields or common rules. Fields keep their distinct
  keywords beside the reference. The tests expand each reference and compare every field with
  the baseline and the validation schema. Run `node tests/mcp-acceptance/discovery.js BASE --compare`
  with a directory containing the base revision's `mcp-server/` to check both protocols and print
  the old and new field labels.
  See the [discovery check, acceptance questions and transcript scorer](../tests/mcp-acceptance/README.md).
- Values from the user's own edition of a code: `code-values.js` holds the optional input `code_values`, the same in every tool that takes it,
  its refusals and the reply with both results. Such a tool exports `codeValues` (fields with unit, meaning, ordinary range and limits) and reads
  `suppliedValues(args)` in `compute`. `code_values_needed` lists the fields. A call without the input does not pass through this module's
  calculation. The input is not logged or stored, and no refusal repeats it. See `docs/mcp/CODE_VALUES.md`.
- Input names: `aliases` maps an earlier input name to the documented one. Both work, and the reply shows the documented name.
- Limits: 64 KiB per request and a maximum JSON nesting depth of 10. Each function
  instance allows 300 anonymous POSTs per minute per IPv4 address or IPv6 /64
  (`MCP_RATE_LIMIT_ANON`) and 3,000 per minute per API key (`MCP_RATE_LIMIT_KEY`).
  Above the limit the reply is HTTP 429 with a JSON-RPC error (code -32029) and
  `Retry-After` set to the seconds left in the current minute. Once the
  exact counter table fills, additional clients share bounded overflow counters.
  For edge enforcement, configure a Vercel WAF rate-limit rule for POST to
  `/api/mcp` and its trailing-slash variant, keyed by source IP, returning HTTP 429
  above 300 requests in 60 seconds per region. The project firewall configuration and its billing
  are managed in Vercel. [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
- API keys (optional, `access.js`): `Authorization: Bearer <key>` is checked against
  the SHA-256 hashes in `MCP_API_KEYS` (entries `<key_id>:<tier>:<sha256>`, made by
  `scripts/mcp-keys.mjs`). A valid key gets its own limit and its tier in the result
  `_meta` under `com.aceengineer/tier`. An unknown key, or another scheme, gets HTTP 401
  with a JSON-RPC error (code -32001). With `MCP_API_KEYS` unset the header is ignored.
- Usage log, one JSON line per tool call through `console.log`: `event`, `tool`, `tier`,
  `key_id` (keyed calls only), `ok`, `status`, `duration_ms` and `ip_hash`. `ip_hash` is
  the first 12 hex characters of HMAC-SHA256 over the UTC date and the IPv4 address or
  IPv6 /64, keyed with `MCP_LOG_SALT` (a random per-instance salt if unset). Rate-limit
  and key refusals log `mcp_rate_limited` and `mcp_auth_failed` lines with the same
  fields. Inputs, results, the input hash, headers and addresses are never logged.
- Data: `data/bsee_annual_production.csv`, summed from BSEE OGOR-A files listed with their
  sha256 and retrieval dates in `data/bsee_annual_production.json`. The table is checked
  against its recorded sha256 when first loaded. `data/cost_escalation_ppi_snapshot.csv` holds the two public
  BLS series only, written with its `.json` sidecar by `scripts/mcp/build_cost_escalation_snapshot.py` in
  worldenergydata, and is checked the same way. `data/bsee_zero_production.csv` lists the lease and field groups whose BSEE records
  total zero, which the production table leaves out; `scripts/mcp/build_bsee_zero_records.py` writes it and its
  `.json`. Rebuild it whenever the production table is refreshed.
  `data/cost_scope_crosscheck_rows.json` holds the published cost figures of `cost_scope_crosscheck` with their source addresses, years and money
  years, pinned by the sha256 in `data/cost_scope_crosscheck.json`; `scripts/mcp/build_cost_crosscheck_snapshot.py` writes both from worldenergydata
  main. `data/bsee_lease_history.jsonl.gz` holds the BOEM records of `bsee_lease_history` for a subset of blocks, pinned by the sha256 in
  `data/bsee_lease_history.json`, which states the rule; `scripts/mcp/build_bsee_lease_history_snapshot.py` writes both from one retrieval of
  the BOEM archives and checks them against the full archives. `lease-holders.js` works out the owners on a date from those records;
  `scripts/mcp/build_bsee_lease_history_golden.py` writes the tool's reference cases from the full archives.
  `data/bsee_decommissioning_estimate.csv.gz` holds the Gulf rows of the curated BSEE decommissioning cost table of worldenergydata
  (the columns the lookup reads, values unchanged) for `bsee_decommissioning_estimate`, pinned by the gzip and CSV sha256 in
  `data/bsee_decommissioning_estimate.json` with the archive address, its sha256 and the retrieval date;
  `scripts/mcp/build_bsee_decommissioning_snapshot.py` writes both with the engine's loader, and
  `scripts/mcp/build_bsee_decommissioning_golden.py` writes the reference cases and the all-lease comparison with the engine. No outbound calls are made.
- Dependencies: none beyond Node's standard library.
- Local mode: `npm run mcp:local` (`local.js`) serves the same handler over stdio with no network connection, no usage log
  and no file written unless `--results-dir` is given. It states the commit and a digest of `mcp-server/` at start.
  Client settings and the record format: `docs/mcp/LOCAL.md`; tests: `tests/js/mcp-local.test.js`.

Run `npm test -- --selectProjects mcp-server --runInBand` from the repository root.

## Adding a tool

A new tool touches only its own files. No shared list, count, limit, question number or registry is edited,
and this README is not edited. `tests/js/mcp-per-tool-files.test.js` fails when a tool lacks one of the
test files below that every tool needs.

| File | Holds |
|---|---|
| `mcp-server/tools/<slug>.js` | `name`, `title`, `description`, `inputSchema`, `compute`, `portedFrom`, `example`, `unitChecks`, `verdicts` if it gives one, `editionBasis` if it cites a standard (a string, or a function of the arguments where the inputs decide it; see `tools/common.js` and `editions.js`) and `catalog` (list text and ranks, see `catalog.js`) |
| `docs/mcp/tools/<tool>.md` | Inputs, limits and one worked example; `tests/js/mcp-examples.test.js` checks it against the first golden result case |
| `tests/js/fixtures/mcp-golden/<tool>.json` | Golden cases from digitalmodel or a hand calculation, and their review basis |
| `scripts/mcp-parity/cases/<tool>.json`, `scripts/mcp-parity/adapters/<tool>.py`, `tests/parity/mcp-parity/<tool>.json` | Parity cases, the digitalmodel adapter and the generated expected values (`generate.py --tool <tool>`) |
| `tests/js/mcp-tools/<tool>.js` | Refused inputs and overflow fields for the shared input tests; for a tool with `verdicts`, its `limitCases` (both sides of each limit) and `unitSlips` (a unit slip that withholds the verdict); `uncited: true` for a method with no code clause to cite; see its `README.md` |
| `tests/mcp-acceptance/questions/<tool>.json` | An array of one or more acceptance questions that call the tool, with ids `<tool>-1`, `<tool>-2`, ... (`tests/mcp-acceptance/questions.js`) |
| `tests/js/fixtures/mcp-discovery/<tool>.json` | `guidance`: phrases the listed description must keep (method reference, limits, warnings); `fields`: the field baseline, printed by `node tests/mcp-acceptance/discovery.js --fields=<tool>` |
| `scripts/mcp/report-tools/<tool>.js` | Labels, plot entry and result sentence for the calculation report (`scripts/mcp-report.js`); see its `README.md` |
| `tests/js/mcp-properties/<tool>.js` | The property spec (random cases, directions, scaling, paths; format in `_helpers.js`), or `{ lookup: '<reason>' }` for a tool that looks data up |
| `tests/js/mcp-tool-<slug>.test.js` | Tests specific to the tool, if any |

Omit `catalog.order` and the ranks to list the tool after the existing ones, by name.

## Continual improvement

Track discovery size across releases and check schema references in each supported client.
