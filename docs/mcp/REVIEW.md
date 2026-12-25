# Review record for an MCP result

Every successful result from Deckhand is provisional. It carries an empty `review` block. An engineer can accept, change or reject the result with a small command, and somebody else can check later that nothing was altered after the decision. The command runs on your computer. The hosted server stores no result and no decision.

## What the server returns

The block is the last field of the result:

```json
{
  "status": "provisional",
  "digest": "sha256:<64 hexadecimal characters>",
  "tool_version": "1.0.0+0123456",
  "reviewer": null,
  "date": null,
  "decision": null,
  "change": null
}
```

- `digest` is the SHA-256 of everything else in the result: inputs, result, warnings, method, assumptions, validity range and code version. `input_hash` covers the tool name and inputs only.
- `tool_version` is the server version and the short commit. A tool has no version number of its own.
- The server always returns `provisional`. A client that does not use the block can ignore it.

## Record a decision

You need Node 18 or later and a copy of this repository. No packages are needed.

1. Save the complete tool result as JSON, for example `result.json`. The result itself, the `tools/call` result and the whole JSON-RPC reply are all accepted. Do not let an assistant shorten or retype it: the digest then fails and nothing can be recorded.
2. Run one of these commands from the repository folder:

```bash
node scripts/mcp-review.js record result.json --reviewer "Reviewer name" --decision accepted

node scripts/mcp-review.js record result.json --reviewer "Reviewer name" --decision changed \
  --change result.burst_pressure_mpa=40 --reason "Reduced for the measured wall thickness"

node scripts/mcp-review.js record result.json --reviewer "Reviewer name" --decision rejected \
  --reason "The design uses another edition"
```

3. Read the inputs, result, warnings, assumptions and method that the command shows. Type the decision to confirm it. The command refuses to run without a terminal, so the answer cannot be piped in.
4. Keep `result.reviewed.json` with the calculation. Write the record digest that the command prints somewhere else, such as the calculation report.

| Option | Use |
|---|---|
| `--change <path>=<value>` | Required for `changed`; repeat it for more fields. It names one value under `result` or `assumptions`, for example `assumptions.0=...` for the first assumption |
| `--reason <text>` | Required for `changed` and `rejected` |
| `--date YYYY-MM-DD` | The date of the decision. The default is today; a future date is refused |
| `--out <file>` | The record file. An existing file is never overwritten |

A change is written in the review block with the old and the new value. The server's own number stays in `result`. Read both: a program that reads only `result` gets the number before the change. To change an input, run the tool again and review the new result.

## Check a record

```bash
node scripts/mcp-review.js verify result.reviewed.json --expect sha256:<the digest noted at step 4>
```

The check fails if an input, result, assumption or any other field was altered, or if the decision, reviewer, date, reason or change was altered. It also fails on a result with no decision. The exit code is 0 when the record holds, 1 when it fails and 2 when the command was used wrongly.

## What the check does not prove

- The digests are checksums, not signatures. A person who alters a record can calculate new digests. `--expect` detects that, because it compares the record with the digest the reviewer noted elsewhere. Without `--expect` the check finds only alterations made without new digests.
- The digest does not prove that the result came from our server. To check that, run the tool again with the same inputs. The same `code.commit` gives the same `digest`.
- The name is what was typed. The command does not check who the person is or whether they are qualified.
- The terminal prompt stops a piped answer. It does not stop a program that controls a terminal. Do not give an assistant the task of running `record`.

## What the server does and does not do

| Point | What it does | What it does not do |
|---|---|---|
| Calculated rather than guessed reasoning | Numbers come from program code. The same inputs and code version give the same result. Inputs outside a tool's limits are refused | It cannot see how the assistant chose the tool or the inputs, or whether the assistant repeats the result correctly. Compare `inputs` with your source |
| Stated assumptions | Each result lists its assumptions, warnings and validity range | Assumptions are text. The decision covers the whole result; there is no separate decision on each assumption. The list may not include every assumption that matters in your project |
| Traceable source and edition | Each result names its method, references, code file and code version. A tool that cites a standard states which edition it follows, or that this was not established | For several tools the edition was not established. Where it was, a later edition exists and was not checked. [EXAMPLES.md](EXAMPLES.md#edition-of-each-standard) lists each tool |
| A person accepts each result | Every result leaves the server as provisional. The command records a decision only after a person types it | Use of the command is voluntary: nothing stops a provisional result from being used. Identity and qualification are not checked, and there is no second reviewer or signature |
| Governed rules: owner | The code has a public history that shows each change | No result or tool names an owner for its rule |
| Governed rules: version | Each result gives the server version and commit | There is no version for each rule. The server version does not show which tools changed |
| Governed rules: approval | Changes are tested against reference cases before release | No result or tool names a person who approved the rule, or a date of approval |
| Governed rules: retirement | None | A rule has no expiry, review date or retired status. An old record does not show that its method was later corrected |

Table: the server on 19 Dec 2026.

## Request the report with the calculation

Set `com.aceengineer/report` to `true` in the tool call's `params._meta`. Use the same setting for every tool. Keep it outside the calculation arguments.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "sling_tension",
    "arguments": { "load_kn": 100, "angle_from_vertical_deg": 30 },
    "_meta": { "com.aceengineer/report": true }
  }
}
```

The first content item and `structuredContent` carry the same calculation. The last item is an embedded MCP resource. Save `resource.text` as HTML using the filename at the end of `resource.uri`. Page 1 gives the result and links to its provenance. The appendix follows. The attachment leaves the review digest unchanged.

With a [local run register](LOCAL.md#results-folder), the server saves both files. Omit the flag to receive a link and generate the report later. Hosted calls and local calls without a register return the proposed attachment name by default and an unregistered copy on request. These copies stay with the caller. Their URIs identify attachments and have no public download address. An unregistered copy is built inside the call, so its reruns (the page 1 curve, Appendix C and the code comparisons) stop after 5 s, which keeps a hosted call inside its 10 s limit. A part that the budget stops is left out and the report says so. The calculation is always returned. For the full report, save the result and print it with `scripts/mcp-report.js`.

## Print a calculation report

Save one complete result or review record. Run this command with Node 18 or later from the repository folder.

```bash
node scripts/mcp-report.js result.json report.html
```

The command checks the result digest and any recorded decision before writing a new file. It refuses conflicting text and structured copies. It never overwrites a file. Keep the JSON with the report. The digest covers the saved result, so it cannot detect later edits to the HTML.

Open the HTML locally and print at 100% on A4 or Letter with browser headers and footers off. Every tool uses the same layout. Page 1 holds the key details:

1. The Deckhand wordmark, report ID, run ID, UTC date and review status. Select the report ID to read the saved inputs, program version, source revisions and library used for parity tests. The link stays inside the file.
2. Five summary entries give the check, result, margin, governing case and remaining checks. **Governs** uses the saved case or the most restrictive reported comparison. It says “not established” when neither identifies a governing criterion. **Still to check** links to the same checks in **Way forward** in Appendix A.
3. **Needs attention**: the items marked under the rules below.
4. Two plots drawn from the result. The first shows each result divided by its limit, at most three on page 1. The second shows how the result changes with one input. The dot uses the saved result and the tool reruns locally at the other points. If a plot is unavailable the report explains why.
5. **Inputs**: the missing, assumed and unusual inputs in full; the others on one line.
6. **Where the inputs lie**, for tools whose inputs the repositories hold a catalogue for (see below).
7. The review sign-off (reviewer name, date, decision, comment) and below it one sentence: "Screening result. Verify with a qualified engineer before use. AceEngineer does not certify this result."

The appendix starts on a new page. **Way forward** lists the outstanding checks before the support address. Where the saved method identifies an unchecked edition, the report names the document and links an exact edition match to its publisher. The links use a local catalogue and require no network access to generate the report.

The remaining sections give all inputs and results, input sensitivity, the catalogue neighbours and the recorded reference cases nearest to the checked inputs with their source, the calculation steps, the edition statement, assumptions, validity range, warnings and the review record (recorded changes beside the original values, digests and code version). A comment longer than 180 characters is shortened on page 1 and printed in full in the appendix.

### Report identity and sensitivity

Use the [local results folder](LOCAL.md#results-folder) to register runs. A review of a registered result keeps its original ID and date. A reply without a register entry gets a copy ID with an R suffix derived from the digest. Its date comes from the saved timestamp when available, otherwise from the day the copy is made. The examples use 20 December 2026 and the first sequence number per tool for reproducibility.

Appendix C reruns each numeric input at ±1, ±2, ±3, ±4 and ±10 percent. The table and plots share the same runs and use the saved result at zero change. The plot heading identifies the quantity and its base value. When a supplied code value replaces an ordinary input, only the supplied value is varied. The pipe plot names the dimensions, grade by yield strength and base MAOP. The curves use the saved pipe properties, even when the tensile strength differs from the catalogue minimum. The result is the quantity on the vertical axis of the page 1 sensitivity plot. A numeric series scales as a whole. A refused input leaves a gap. A zero result, missing method or code mismatch gives no percentage comparison. The section states “not established” and gives the reason. The stability report shows the sensitivity of intact transverse GM. That plot describes the intact condition only.

The pipe report compares burst pressure with the API tool on the same reduced wall. An API design limit needs a supplied factor. The ISO 13623 scenario uses the normal-class seamless-pipe method in digitalmodel, with the corrosion allowance deducted and no fabrication deduction. The edition and applicability of that method require review. Neither scenario supplies regulatory values for the US or Canada.

### What page 1 marks

The rules use only what the tool declares or returns. The two thresholds are choices of this report, not code rules.

| Mark | Rule |
|---|---|
| Missing | An optional input that was not supplied and has no stated default. Inputs the tool does not use for the case given are not marked |
| Assumed | An optional input that was not supplied and whose description states a default; the tool used that default |
| Outside range, Near edge, At limit | A value outside the tool's ordinary range (its unit checks), in the outer 10 % of that range, or in the outer 5 % of the tool limits or at a limit. The fraction is taken on a log scale for a range that spans a factor of ten or more. Zero is never marked |
| Not standard, Not API 5L | A pipe size or strength that is not in the catalogue |
| Fails, Withheld | The saved verdict |
| Small margin | The governing result uses 90 % or more of its limit and passes |
| Old edition, Edition | The tool states that a later edition exists and was not checked, or that the edition was not established |
| Supplied, Warning | Code values supplied by the user, and the tool's warnings (two on page 1, the rest in the appendix) |

### Where the inputs lie

| Inputs | Catalogue | Source |
|---|---|---|
| Pipe outside diameter and wall (11 pipe tools) | ASME B36.10M schedules, `scripts/mcp/catalogues/line-pipe-sizes.json` | digitalmodel `src/digitalmodel/materials/line_pipe.py`, which cites ASME B36.10M without an edition |
| SMYS and SMTS of 10 of those tools | API 5L grades, `scripts/mcp/catalogues/api-5l-grades.json` | digitalmodel `src/digitalmodel/materials/grades.py`, which cites API 5L 46th edition, Table 6 (PSL1) and Table 7 (PSL2), SI |
| Weld detail class of `sn_fatigue_life` | The tool's own curve parameters | DNV-RP-C203 (October 2011) Tables 2-1 to 2-3, ported from digitalmodel `fatigue.c203_sn_tables` |

Table: catalogues used to place an input.

A dimension matches a standard size when it agrees within 0.051 mm (a value given to 0.1 mm); a strength matches when it agrees within 0.5 MPa. Both tolerances are choices of this report. The repositories hold no chain or sling catalogue that cites a public standard, and no tool takes a chain or sling size, so those tools have no such plot.

### Page fit

`scripts/mcp/report-budget.js` estimates the height of page 1 from its line counts and plot heights. A test fails when the estimate exceeds 272 mm, the A4 height inside the report's page margins, for any recorded case, tool example, long review comment or set of supplied code values. The constants were set against Chromium's print layout and are at least the measured height for every recorded case. `tests/visual/report-page-one.spec.js` measures the print layout itself in the Playwright container of the visual job. Page 1 keeps the A4 text width on Letter paper. Check the print preview for Letter.

The verdict and calculation come from the saved result. The sensitivity plots and comparison runs require matching tool code on your computer. A result saved by the local server with `--results-dir` is compared by its source digest, the SHA-256 of every file in `mcp-server/`, so an uncommitted edit is detected. Any other reply is compared by tool version and commit, and an uncommitted edit under `mcp-server/` is not detected. When the code differs, or either side names no commit, the report omits the reruns and explains why. A refused call cannot produce a report. If the tool withholds a verdict, check the input units. Tables normally show four significant figures. A failed ratio close to one shows extra digits so you can see which side of the limit it falls on.

If you supplied code values, page 1 marks them for attention, and appendix B lists them with their units and the edition you stated. AceEngineer did not check them against the standard. The answer and worked steps use those values. The embedded reply keeps both the supplied and reference results.

The report works through pressure containment, S–N fatigue and two-leg sling tension. For fatigue it works one stress range on each occupied slope and sums damage across all occupied ranges. Other tools give the method without worked steps.

Long series are summarised on paper. The complete saved result, including the review block, is embedded as hidden text in the HTML element with ID `result-data`. The same digest check applies to the JSON extracted from that element. Handwritten notes stay on the paper copy.

The report includes the inputs and reviewer details. It sends nothing to a server. Keep the files with the calculation.

### Local examples

Run `node scripts/mcp/report-drafts.js` to rebuild the five drafts in this folder. The script checks each local result, warning list and reference list against its recorded case before writing the file. The examples carry the local server source digest and stay outside the site build.

| Draft | What governs | Quantity varied in the page 1 plot |
|---|---|---|
| [Pressure containment](pipe-draft.html) | Maximum allowable operating pressure | Wall thickness |
| [S–N fatigue](fatigue-draft.html) | The stress range contributing the most damage | Stress ranges scaled together |
| [Anode design](anode-draft.html) | Initial current demand in this case | Design life |
| [Mooring catenary](mooring-draft.html) | Static tension peaks at the fairlead. Breaking load is not supplied. | Horizontal tension |
| [Lease history](lease-draft.html) | No engineering limit applies to a record lookup. | No sensitivity calculation |

### Connecting a calculation to the report

Use the tool name as the key in `scripts/mcp/report-plots.js`. The entry supplies `checked`, a list of `checks`, `limit` comparisons and a `sweep`. A tool may also identify a specific governing case with `governs`. Give a reason in `none` when a comparison or a sweep has no basis. A tool added after #457 gives the same entry in `scripts/mcp/report-tools/<tool>.js` instead (its README shows the form); `report-plots.js` refuses a file without a `checks` list.

Set `sweep.input` to the input to vary and `sweep.y` to the result path, for example `fairlead_tension_kn` or `intact.gm_trans_m`. The report reads the names and units from `report-labels.js`. The same result path feeds the default headline, the page 1 curve, Appendix C and the recorded comparisons. A calculation with a more specific verdict can supply its own wording in `report-answer.js`. The layout, identity, review and print rules are shared. Only pressure containment requests the extra code comparisons in `report-containment.js`.
