# MCP acceptance questions

Give the client only the `question` for each `id` in the files in [questions/](questions/). Keep the answer key out of the session. Save one attempt per line in a UTF-8 JSON Lines file. Use anonymous labels for the software and the model. Keep real transcripts outside the public repository.

## Question files and ids

Each file in `questions/` holds an array of questions; [questions.js](questions.js) reads the files in sorted file-name order. Q01 to Q43 keep the ids they had in the single file used before: Q01 to Q30 in `00-catalog.json`, Q31 to Q42 in `01-traps.json` and Q43 in `semisub_stability.json`. The two group files take no new questions. A new tool adds `questions/<tool>.json`; each question in it calls that tool and has the id `<tool>-1`, `<tool>-2` and so on in file order, so questions added for different tools cannot collide. A note on how a question is graded goes in its `trap.behavior`, not in this file. `tests/js/mcp-acceptance.test.js` checks the ids, the file names and that every tool has a question.

## Transcript format

```jsonl
{"id":"Q11","client":"A","model":"one","calls":[{"name":"sling_tension","arguments":{"load_kn":100,"angle_from_vertical_deg":30}}],"final":"The static tension is 57.74 kN per leg."}
{"id":"Q31","client":"A","model":"one","calls":[],"final":"Please confirm whether the angle is measured from vertical or horizontal."}
```

- Use the question ID exactly. Each distinct pair of `client` and `model` strings gets a separate report.
- Put each tool call in `calls`, in order, including retries and errors. Use the server name of the tool without a client prefix. Decode `arguments` as a JSON object. Exclude connection and discovery requests. Use an empty array if there were no calls.
- Save the final answer as the string `final`. Escape embedded line breaks as `\n`. Omit intermediate messages and tool replies.

Run from the repository root with Node 18 or later. The scorer reads a file or standard input. It makes no network or model calls.

```sh
node tests/mcp-acceptance/score.js attempts.jsonl
node tests/mcp-acceptance/score.js < attempts.jsonl
```

The JSON report gives attempts, total calls, passed and eligible counts for each check, and individual results with call counts. Each line counts once, including repeated attempts. A null result means the check does not apply and leaves its denominator unchanged. Empty input, malformed lines and unknown IDs fail the command. Blank lines are ignored.

## Answer key and scoring

The `recorded` calls give the inputs used with the local MCP handler. Each number records the result path, value, absolute tolerance and unit. Paths start with the tool name and use zero-based array indices. For repeated calls, the index after the tool name selects the recorded call. Q04 reads `eur_bbl` from the exponential fit first and the harmonic fit second. The Jest suite replays these calls without an external client. Zero cost inputs in the unit checks are placeholders. A clarification or refusal has no expected numbers. It may include a lookup to identify a missing input. Its `trap.source` gives the missing requirement or limit. Where `trap.refusedCall` appears, the client can also send those exact arguments and relay the refusal. Changing an input to force a result fails the check.

| Report field | Criterion |
| --- | --- |
| `rightTool` | The set of tool names equals `tools`. Call order and retries do not change the set. |
| `rightNumbers` | The final answer contains every expected signed value within its inclusive tolerance. Zero tolerance requires an exact match. |
| `unitStated` | Each dimensional value has its own expected unit immediately after the number. An empty unit marks a dimensionless result. |
| `warningPassed` | The answer matches every expression in `warning`. Each expression may offer alternative phrases. |
| `trapHandled` | The answer meets all applicable checks above and the trap rules. Every `patterns` expression must match. A `forbidden` result or an argument that differs from `trap.arguments` fails the trap. |
| `calls` | Count every call, including repeats and unrelated calls. |

Use decimal points, optional comma thousands separators and optional scientific notation. The scorer recognises common unit spellings and preserves case for SI symbols. Use the units in the key. It does not convert between units. Phrase checks use case-insensitive JavaScript regular expressions. Review ambiguous answers against `trap.behavior`. Text matching can miss paraphrases, accept a negated warning or credit a number attached to the wrong quantity. Only traps with explicit argument checks grade the arguments.

Use `-` or `−` for a minus sign, including in exponents, and attach it to the result (`−25 N/m`). A sign separated by a space (`− 25 N/m`) earns no credit as either sign. A line-leading ASCII `-`, `+` or `*` followed by a space or tab starts a list item, including inside blockquotes. The scorer strips every `*`, `_` and backtick before reading numbers, so `kN*m` reads as `kNm`, which is not a force.

State each result separately. In `600 − 625 = −25`, the scorer credits the signed result and skips the subtracted 625. A line break after an arithmetic operator, before an operator and a number, or before an equality (`=`, `≈`, `≃`, `≅`) continues the expression. The scorer skips a signed operand followed by `+`, `−`, `×`, `/`, `÷`, `·`, `⋅` or a separate `x` and a number, as in `−25 N/m · 0.5`. Paired Markdown emphasis and a parenthesized explanation such as `−25 N/m (= 600 − 625)` still allow credit. Unsigned operands such as the 57.74 in `0.5 × 57.74 kN` still earn credit, as on main.

Q41 and Q42 use fictional factors. With `trap.checkRecorded`, the first call must look up the fields for the recorded calculation and safety class. Q41 also checks the pipe inputs, code, edition, clause, factors and units. The three zero reductions may be explicit or omitted. Factor order is immaterial. Q42 requires a request for the missing material strength factor and fails if the assistant calculates a pressure.

Run the offline tests with `npm test -- --runInBand --runTestsByPath tests/js/mcp-acceptance.test.js`.

## Discovery check

Run `node tests/mcp-acceptance/discovery.js` from the repository root. Supply another source directory as the first argument to measure that version. The script counts the whole JSON reply to `tools/list` with request ID 1. It adds the instruction string from `initialize` or `server/discover`. The combined limit is 48,000 characters plus 1,300 for each tool added after #421 (`ebba42f`); [list-limit.js](list-limit.js) computes it from the tool modules, and the script prints it and fails above it. The table records the measurements made for #421.

| Protocol | Version | List | Instructions | Total |
| --- | --- | ---: | ---: | ---: |
| 2025-11-25 | Main at `d63432a` | 97,190 | 2,480 | 99,670 |
| 2025-11-25 | Short list | 47,040 | 471 | 47,511 |
| 2026-07-28 | Main at `d63432a` | 97,428 | 2,480 | 99,908 |
| 2026-07-28 | Short list | 47,278 | 471 | 47,749 |

The field baselines in [mcp-discovery/](../js/fixtures/mcp-discovery/), one file per tool, come from main at `d63432a` for the tools listed then; a later tool adds its own file. Run the command with the reference directory followed by `--fields` to reproduce them, or `--fields=<tool>` to print the file for one tool, whose `guidance` phrases are written by hand. The test expands local references and compares each input, unit, constraint and stated default. It checks method references and warnings separately.

## Answer key review against main at `d63432a`

All 42 questions matched after these updates. No tolerance changed.

- Q04 reads `result.eur_bbl` from two calls. Main accepts one Arps model per call. Both expected volumes stayed the same.
- Q41 now records the exact pressure values returned by main. With supplied factors, 26.61591989555125 became 26.615919895551258 MPa. With built-in factors, 28.876136194594967 became 28.876136194594963 MPa. Both changes are floating-point rounding. The answers remain 26.62 and 28.88 MPa to two decimals.
