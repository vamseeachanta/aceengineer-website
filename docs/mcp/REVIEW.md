# Review record for an MCP result

Every successful result from the AceEngineer MCP server is provisional. It carries an empty `review` block. An engineer can accept, change or reject the result with a small command, and somebody else can check later that nothing was altered after the decision. The command runs on your computer. The server stores no result and no decision.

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

## Print a draft calculation report

Save one complete result or review record. Run this command with Node 18 or later from the repository folder.

```bash
node scripts/mcp-report.js result.json report.html
```

The command checks the result digest and any recorded decision before writing a new file. It refuses conflicting text and structured copies. It never overwrites a file. Keep the JSON with the report. The digest covers the saved result, so it cannot detect later edits to the HTML.

Open the HTML locally and print at 100% on A4 or Letter with browser headers and footers off. The report prints on two pages, or three for a long input list. The first page opens with an executive summary of at most five lines: what was checked, the result against its limit, the margin, what governs and what the engineer must still check. Two plots follow, drawn from the result. The first shows each result divided by its limit. The second shows how the result changes with one input; the tool is run again on this computer for each point, with the other inputs as saved, and a dot marks the checked case. The inputs, results, warnings, method, limits, sources and review follow. The report shows any recorded changes beside the original values. Check the print preview for long review notes.

The verdict reads without colour: each status has its own word and marker shape, and a bar that does not meet its limit is hatched. A tool without a limit, such as a lease lookup, has no limit plot, and the report states why. `scripts/mcp/report-plots.js` holds one entry per tool: the summary wording, the limit rows and the plotted input with its range. A test fails when a tool has no entry. The same saved result always gives the same file.

The report uses the saved verdict and numbers; the second plot is the only part calculated on your computer. The second plot is drawn only when your computer runs the code that produced the saved result, because otherwise the curve need not pass through the dot. A result saved by the local server with `--results-dir` is compared by its source digest, the SHA-256 of every file in `mcp-server/`, so an uncommitted edit is detected. Any other reply is compared by tool version and commit, and an uncommitted edit under `mcp-server/` is not detected. When the code differs, or either side names no commit, the report leaves the second plot out and states both versions; check out the commit it names to draw the plot. A refused call cannot produce a report. If the tool withholds a verdict, check the input units. Tables normally show four significant figures. A failed ratio close to one shows extra digits so you can see which side of the limit it falls on.

If you supplied code values, the first page lists them with their units and the edition you stated. AceEngineer did not check them against the standard. The answer and worked steps use those values. The embedded reply keeps both the supplied and reference results.

The report works through pressure containment, S–N fatigue and two-leg sling tension. For fatigue it works one stress range on each occupied slope and sums damage across all occupied ranges. Other tools give the method without worked steps.

Long series are summarised on paper. The complete saved result, including the review block, is embedded as hidden text in the HTML element with ID `result-data`. The same digest check applies to the JSON extracted from that element. Handwritten notes stay on the paper copy.

The report includes the inputs and reviewer details. It sends nothing to a server. Keep the files with the calculation.

To rebuild the three drafts under `docs/mcp`, run `node scripts/mcp/report-drafts.js`. It calls the tools locally and checks each result, warning list and reference list against the recorded case before replacing that draft. Each draft is saved in the local server's results form with this checkout's source digest, so the second plot is drawn.
