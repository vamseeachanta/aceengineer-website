# MCP acceptance questions

Give the client only the `question` for each `id` in [questions.json](questions.json). Keep the answer key out of the session. Save one attempt per line in a UTF-8 JSON Lines file. Use anonymous labels for the software and the model. Keep real transcripts outside the public repository.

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

Q41 and Q42 use fictional factors. With `trap.checkRecorded`, the first call must look up the fields for the recorded calculation and safety class. Q41 also checks the pipe inputs, code, edition, clause, factors and units. The three zero reductions may be explicit or omitted. Factor order is immaterial. Q42 requires a request for the missing material strength factor and fails if the assistant calculates a pressure. Q44 has 12 years of maxima and asks for the 100 year height: the answer gives the level, says that no confidence interval is available and that the period is far beyond the record, and fails if it states an interval.

Run the offline tests with `npm test -- --runInBand --runTestsByPath tests/js/mcp-acceptance.test.js`.

## Discovery check

Run `node tests/mcp-acceptance/discovery.js` from the repository root. Supply another source directory as the first argument to measure that version. The script counts the whole JSON reply to `tools/list` with request ID 1. It adds the instruction string from `initialize` or `server/discover`. The combined limit is 50,600 characters (48,000, plus 1,300 each for semisub_stability, PRO-148, and extreme_wave_height, PRO-151).

| Protocol | Version | List | Instructions | Total |
| --- | --- | ---: | ---: | ---: |
| 2025-11-25 | Main at `d63432a` | 97,190 | 2,480 | 99,670 |
| 2025-11-25 | Short list | 47,040 | 471 | 47,511 |
| 2025-11-25 | With semisub_stability and extreme_wave_height (PRO-148, PRO-151) | 48,981 | 471 | 49,452 |
| 2026-07-28 | Main at `d63432a` | 97,428 | 2,480 | 99,908 |
| 2026-07-28 | Short list | 47,278 | 471 | 47,749 |
| 2026-07-28 | With semisub_stability and extreme_wave_height (PRO-148, PRO-151) | 49,219 | 471 | 49,690 |

The field baseline in [mcp-discovery.json](../js/fixtures/mcp-discovery.json) comes from main. Run the command with the reference directory followed by `--fields` to reproduce it. The test expands local references and compares each input, unit, constraint and stated default. It checks method references and warnings separately.

## Answer key review against main at `d63432a`

All 42 questions matched after these updates. No tolerance changed.

- Q04 reads `result.eur_bbl` from two calls. Main accepts one Arps model per call. Both expected volumes stayed the same.
- Q41 now records the exact pressure values returned by main. With supplied factors, 26.61591989555125 became 26.615919895551258 MPa. With built-in factors, 28.876136194594967 became 28.876136194594963 MPa. Both changes are floating-point rounding. The answers remain 26.62 and 28.88 MPa to two decimals.
