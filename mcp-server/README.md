# Deckhand

**Make engineering easy again.** Deckhand lets your AI assistant run engineering calculations. You ask one question, the assistant runs one calculation, and the reply gives the number with its method, units, code edition, warnings and limits. An engineer decides. There is no sign-in, no API key and no form to fill in, so it adds no engineering overhead or bureaucracy.

**Install in Claude Code with one command:**

```bash
claude mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp
```

Run `claude mcp list` first. If `aceengineer` is already there, skip the install, so that the tools do not appear twice. Other assistants: [Other clients](#other-clients).

**Try it.** Start a new chat and ask:

> Use Deckhand to find the tension in each leg of two identical slings carrying a centered 100 kN load at 30 degrees from vertical.

<!-- readme-example: sling_tension -->
The assistant calls `sling_tension` with these arguments:

```json
{"load_kn": 100, "angle_from_vertical_deg": 30}
```

The server replies with this, shown here without the method, assumptions, validity range, checksum and review block that follow it:

```json
{
  "notice": "Screening result. Verify with a qualified engineer before use.",
  "result": {
    "tension_per_leg_kn": 57.735026918962575,
    "vertical_force_per_leg_kn": 50,
    "left_horizontal_force_kn": -28.867513459481284,
    "right_horizontal_force_kn": 28.867513459481284
  }
}
```

By hand: each leg carries 50 kN vertically, so the tension is 50 / cos 30° = 57.735 kN per leg. If the assistant answers without calling the tool, Deckhand is not switched on in that chat.

**What it is not.** Deckhand is a screening tool, not a design approval. Verify every result with a qualified engineer before use. It does not replace your copy of the code. It keeps no inputs or results. Use public or non-confidential inputs, or [run it on your own computer](#run-it-on-your-own-computer).

## Other clients

Server address: `https://www.aceengineer.com/api/mcp`. Transport: Streamable HTTP. No sign-in, API key or header. Every tool is read-only.

| Client | Add Deckhand | Check the connection |
|---|---|---|
| Claude on the web, Desktop and mobile | Connectors, **Add custom connector**, the address above, **No sign-in** | Turn Deckhand on under **+** in a chat |
| OpenAI Codex CLI | `codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp` | `codex mcp list` |
| Gemini CLI | `gemini mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp` | `gemini mcp list` |
| ChatGPT (Business, Enterprise, Edu) | Plugins, **Add custom MCP server**, the address above, no authentication | Type `@` and select Deckhand |
| Any other MCP client | Remote Streamable HTTP, the address above | `tools/list` |

Each step in full, with troubleshooting: [docs/mcp/INSTALL.md](../docs/mcp/INSTALL.md). Three checks tell you that it works: the client lists `aceengineer` (configured), shows it as connected, and calls a tool in a chat (the test question above).

## Tools by discipline

Every tool states its inputs with units, refuses values outside its range and says what to change. The live list is `tools/list` and the [/mcp page](https://www.aceengineer.com/mcp/). Inputs, limits and one worked example for each tool: [docs/mcp/tools/](../docs/mcp/tools/).

| Discipline | Tools | Basis |
|---|---|---|
| Pipe and pipeline strength | `pipe_wall_thickness`, `pipe_burst`, `pipe_collapse`, `ovality_collapse`, `propagating_buckle`, `pipe_pressure_containment_dnv`, `pipe_combined_loading`, `pipe_bending_external_pressure`, `slay_strain`, `corrosion_capacity`, `thermal_growth` | ASME B31.1, B31.3, B31.4 and B31.8; API RP 1111; DNV-ST-F101; DNV-RP-F101; EPRG |
| Pipeline stability and current loads | `submerged_pipe_weight`, `stability_weight`, `morison_pipe_loads`, `current_drag` | DNV-RP-F109; DNV-RP-C205; Morison equation |
| Mooring, towing, lifting and marine operations | `mooring_catenary`, `snapback_energy`, `towline_load`, `bollard_pull_required`, `berthing_energy`, `sling_tension`, `jtube_pull_in`, `weather_window`, `scatter_workability` | Catenary; DNV-ST-N001; DNV-RP-H103; PIANC WG33; static equilibrium; your wave record or scatter table |
| Floating structures and waves | `semisub_stability`, `semisub_heave`, `wave_number`, `tank_sloshing_period`, `seabed_pressure` | SNAME PNA; Faltinsen; linear wave theory; API 650 Annex E |
| Fatigue and corrosion protection | `sn_fatigue_life`, `cathodic_protection_anode_design` | DNV-RP-C203; DNV-RP-B401 |
| Geotechnics | `pile_axial_capacity_clay`, `mudmat_bearing_capacity` | API RP 2GEO alpha method; Brinch Hansen |
| Wells, production and public records | `casing_kick_tolerance`, `decline_and_eur`, `bsee_production_lookup`, `bsee_lease_history` | Static kick tolerance; Arps; BSEE and BOEM public files |
| Cost and economics | `cost_scope_crosscheck`, `cost_escalation_factor`, `cash_flow_value`, `wind_lcoe` | Published awards; BLS producer price indices; NPV and IRR; fixed charge rate |
| Your own code edition | `code_values_needed` | The edition checked for each calculation |

Each result that cites a standard states the edition it follows, or says that the edition was not established. Each calculation adapts a function of the open-source [digitalmodel](https://github.com/vamseeachanta/digitalmodel) or [worldenergydata](https://github.com/vamseeachanta/worldenergydata) library and names it in the reply. The record lookups read public snapshots that ship with the server and name the source of each figure.

## The code is an input too

The same pipe can need a different wall under another code. A result for one code is only half the answer, so where a tool holds more than one code it gives the result for each code, which one governs and why they differ. More tools gain this as they grow.

<!-- readme-example: pipe_wall_thickness -->
Example: one straight pipe, 323.9 mm outside diameter, 10 MPa design pressure, 3 mm corrosion allowance, under four ASME codes. The allowable stresses and design factors are example inputs.

```json
{
  "design_pressure_mpa": 10,
  "outside_diameter_mm": 323.9,
  "corrosion_allowance_mm": 3,
  "mill_undertolerance_fraction": 0.125,
  "smys_mpa": 241,
  "smts_mpa": 414,
  "b31_1": {"allowable_stress_mpa": 118, "joint_efficiency": 1, "weld_strength_factor": 1, "y": 0.4},
  "b31_3": {"allowable_stress_mpa": 138, "quality_factor": 1, "weld_strength_factor": 1, "y": 0.4},
  "b31_4": {"design_factor": 0.72, "joint_factor": 1},
  "b31_8": {"design_factor": 0.72, "joint_factor": 1, "temperature_derating_factor": 1}
}
```

Part of the reply:

```json
{
  "result": {
    "governing_code": "ASME B31.1",
    "governing_nominal_thickness_mm": 18.599531615925056,
    "thinnest_nominal_thickness_mm": 12.333218072844625
  }
}
```

| Code | Pressure design wall (mm) | Nominal wall to order (mm) |
|---|---:|---:|
| ASME B31.1 | 13.27 | 18.60 |
| ASME B31.3 | 11.40 | 16.46 |
| ASME B31.4 | 9.33 | 12.33 |
| ASME B31.8 | 9.33 | 12.33 |

The reply also says why they differ. B31.1 and B31.3 use a tabulated allowable stress at the design temperature and add the mill undertolerance. B31.4 and B31.8 use SMYS times a design factor and, as implemented, the nominal wall. Check the allowable stresses against the stress table of your code for the material, temperature and edition.

## Bring your own code edition

If you work to an edition that Deckhand does not hold, use the values from your own copy. Today the fatigue, DNV pressure containment and anode design tools take them.

1. Ask for the check and name your edition. The assistant calls `code_values_needed`, which lists each value with its unit, meaning and ordinary range.
2. The assistant reads the values in your document, in your own chat, and you confirm them.
3. The assistant calls the calculation with `code_values`. The reply gives the result with your values beside the result with ours, the difference and the value that causes it.

The server receives numbers, units, field names and the short names of the standard, the edition and the clause. Your document stays with you. The server stores nothing and logs none of it. A missing value is refused, never filled in from our edition. Full rules: [docs/mcp/CODE_VALUES.md](../docs/mcp/CODE_VALUES.md).

<!-- readme-example: pipe_pressure_containment_dnv -->
Example with made-up values. The code, its edition and the factor 1.2 belong to no real standard.

```json
{
  "outside_diameter_m": 0.5,
  "wall_thickness_m": 0.02,
  "smys_mpa": 450,
  "smts_mpa": 535,
  "safety_class": "normal",
  "design_pressure_mpa": 28,
  "code_values": {
    "standard": "Made-up Code",
    "edition": "2030",
    "clause": "1.2",
    "values": [
      {"field": "gamma_sc", "value": 1.138, "unit": "dimensionless"},
      {"field": "gamma_m", "value": 1.2, "unit": "dimensionless"},
      {"field": "gamma_inc", "value": 1.1, "unit": "dimensionless"},
      {"field": "alpha_u", "value": 0.96, "unit": "dimensionless"}
    ]
  }
}
```

Part of the reply:

```json
{
  "result": {
    "statement": "Values supplied by the user from Made-up Code 2030, clause 1.2. Not checked by AceEngineer.",
    "summary": "maop_mpa is 27.67 with the supplied values and 28.88 with ours (-4.167 %). Main cause: gamma_m. Values that differ: gamma_m."
  }
}
```

## Run it on your own computer

For confidential inputs, run the same tools as a local process. It opens no network connection, starts no other process and writes nothing unless you ask it to. It needs Node 18 or later and no `npm install`.

```bash
git clone --depth 1 https://github.com/vamseeachanta/aceengineer-website
claude mcp add --transport stdio --scope user aceengineer-local -- node /path/to/aceengineer-website/mcp-server/local.js
```

Codex and Gemini settings, and the record of each result: [docs/mcp/LOCAL.md](../docs/mcp/LOCAL.md).

## Privacy

- Calculations run on the server. It stores no inputs and no results.
- The log records, for each tool call, the tool name, the access tier, the duration, whether it succeeded and a keyed hash of the client network that changes daily and cannot be turned back into the address. It does not record inputs, results or headers.
- The hosting platform keeps its own request logs.
- Each result carries a SHA-256 checksum of its inputs, so that you can repeat it.

## Check and sign off a result

Every result ends with a review block that is always provisional. The server never fills it in. `npm run mcp:review` records an engineer's decision against the result's checksum on your own computer: [docs/mcp/REVIEW.md](../docs/mcp/REVIEW.md).

## Report a problem

- A wrong number, a refusal you think is wrong or a missing input: open an issue in this repository with the tool name, the arguments (public values only) and the `input_hash` from the reply.
- Or email [support@aceengineer.com](mailto:support@aceengineer.com) with the name of your assistant, the tool and any error message.
- Leave out confidential data and credentials.
- Connection problems: [Troubleshooting](../docs/mcp/INSTALL.md#troubleshooting).

[Terms of use](https://www.aceengineer.com/mcp/terms/) · [Worked example for every tool](../docs/mcp/EXAMPLES.md)

## For developers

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
  `scripts/mcp/build_bsee_lease_history_golden.py` writes the tool's reference cases from the full archives. No outbound calls are made.
- Dependencies: none beyond Node's standard library.
- Local mode: `npm run mcp:local` (`local.js`) serves the same handler over stdio with no network connection, no usage log
  and no file written unless `--results-dir` is given. It states the commit and a digest of `mcp-server/` at start.
  Client settings and the record format: `docs/mcp/LOCAL.md`; tests: `tests/js/mcp-local.test.js`.

Run `npm test -- --selectProjects mcp-server --runInBand` from the repository root.

README check: `npm run mcp:readme` runs the first screen, the install lines and the worked examples of this file against the in-process handler. Add `-- --local` for the local process or `-- --url <endpoint>` for a hosted endpoint. It prints one line per check and the pass rate (`scripts/mcp-readme-check.js`, `tests/js/mcp-readme.test.js`).

### Adding a tool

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
