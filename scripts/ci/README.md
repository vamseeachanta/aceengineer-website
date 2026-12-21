# Main health and workflow times

The PR target is two minutes. Visual regression and two Jest jobs run in parallel after one offline build. Python, docs, registry, claims and SEO checks use the same artifact. MCP parity runs independently. The nightly rebuild calls the same workflow. Changes to the damping page or its generator require reproducible public inputs.

## Test selection

Jest discovers files from the normal project configuration. Each runner assigns the longest remaining file to the job with the lowest total duration. New files get one second until measured. The CI configuration skips only the local build prerequisite.

`jest-times.json` records milliseconds for 104 files at `4bb065f`. Timings come from a local three-worker run and, for the nine slow files timed in [the hosted Jest log](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50661430119/job/156325054877), from that log. To refresh, run `npm test -- --maxWorkers=3 --json --outputFile="$TMPDIR/jest.json"`. For each passing suite in `testResults`, use its repository-relative name and subtract `startTime` from `endTime`. Keep absolute paths and raw results out of Git.

On PRs, compare the merge commit with its base, including both names of renamed files. `tests/visual/selection.js` maps changes to the screenshot pages. Shared or unknown inputs select all pages. A missing diff runs the full suite. Navigation, chart, newsletter, theme and focused contrast checks run on every PR. Main, nightly and manual runs also compare all baselines and crawl every built page for link contrast. Editing the contrast test or its baseline runs the crawl on the PR too.

## Paired local runs on 20 December 2026

Each comparison used the same offline build, Node 26, three workers per Jest process and fresh caches. Seconds include startup. The two jobs ran concurrently, so the slower job determines elapsed time.

| Commit | Passing suites | One job (s) | Job 1 (s) | Job 2 (s) |
|---|---:|---:|---:|---:|
| `c96635a` | 101 | 56.2 | 49.9 | 26.7 |
| `4bb065f` | 102 | 68.2 | 52.2 | 30.4 |

The local environment blocked subprocess or socket operations in 12 suites. Both timings exclude those suites. CI includes them. Jest discovery verified all 113 and 114 files respectively, with no duplicates. Playwright listed 46 checks for each PR diff and 140 for each full run. Neither diff touched a screenshot page. Browser and end-to-end timings require hosted runs.

## Main health

Run `python3.12 scripts/ci/main_health.py` with GitHub CLI access. The command prints one JSON record. Exit 0 requires successful push workflows at the current main commit and a successful scheduled run started within 36 hours. This allows 12 hours for scheduling delays. Exit 1 includes incomplete checks and lookup errors. Both normal and `--dry-run` modes are read-only. The log lists test identifiers found in failed job logs, which can be incomplete after a timeout or log expiry. The nightly commit may differ from the current commit.

## Before the changes on 20 December 2026

Sampled up to 30 latest runs per workflow with `gh api repos/{owner}/{repo}/actions/workflows/FILE/runs?per_page=30`. Times in seconds include queueing, from `created_at` to `updated_at` for completed runs excluding skips and cancellations. Shares use all sampled runs. Failed job steps and selected logs identify causes. Cancellation events show which trigger was affected. Forecasts above have yet to be measured on hosted runners.

| Workflow | Runs | Median (s) | Slowest (s) | Cancelled | Failed | Observations |
|---|---:|---:|---:|---:|---:|---|
| `ci.yml` | 30 | 150.5 | 249 | 0 (0.0%) | 1 (3.3%) | Jest mooring line loss test. |
| `mcp-live-smoke.yml` | 22 | 119.5 | 253 | 0 (0.0%) | 11 (50.0%) | Live endpoint smoke test still failed after retry. |
| `mcp-smoke.yml` | 16 | 21 | 90 | 0 (0.0%) | 11 (68.8%) | Live tool list and tool calls failed. |
| `nightly-rebuild.yml` | 30 | 6 | 373 | 0 (0.0%) | 0 (0.0%) | — |

For pull requests alone, `ci.yml` finished 22 runs with a median of 149 seconds and a maximum of 249 seconds.

[Reusable workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations) set timeouts on each executing job.

## Touched-module PR gate

`fast_gate.py` compares the PR merge commit to its base with NUL-separated paths
and both sides of renames. Reviewed routes cover competitor analysis, content
sync, SEO audit/config and the NPV engine (including browser/render/parity tests).
Direct Python/Jest test edits run those tests. Each selective run adds routing
and theme smoke tests; MCP parity, build, registry, claims and SEO checks remain
unconditional. Jest retains the duration-balanced shards from #488.

Shared inputs, unreviewed modules, deleted paths and missing history run both
full suites. Add an explicit route and regression coverage when extending the
map: import-only discovery misses filesystem reads and browser-loaded scripts.
Main, nightly and manual runs always select the full suites. PR cancellation is
inherited from #488. npm uses package-lock.json; uv uses uv.lock and frozen sync.
No new cache of generated build output or installed dependencies is introduced.

Inspect a run with `python scripts/ci/fast_gate.py python --dry-run` (or `jest`).
Only `GITHUB_EVENT_NAME=pull_request` with a resolvable `BASE` enables selection.

### Local fast-gate measurements

Both modes ran on commit `158010d`, Python 3.12.10 and Node 26.14.0,
without installing packages. The representative changed-module input was
`scripts/seo/audit.py`; the working tree and application code were identical.
Elapsed seconds include process startup; these are single runs, not medians.

| Mode | Python elapsed | Result |
|---|---:|---|
| Before: full Python/docs suite | 15.364 s | 479 passed, 13 failed, 1 skipped |
| After: SEO module plus routing smoke | 0.474 s | 61 passed |

The full run has local build/dependency and platform failures, including missing
Jest/Playwright and the main-health subprocess fixture. These timings therefore
do **not** establish a passing end-to-end speedup. Jest could not run in either
mode because this fresh checkout has no node_modules; no installs were allowed.
Hosted CI must supply the full passing comparison and cache-hit measurements.
The selector's 25 contract tests and all 41 MCP parity tests passed locally.

Reproduce the paired Python command generation on one commit:

```python
from scripts.ci.fast_gate import command, select
# Execute each command with subprocess.run and time.perf_counter.
before = command("python", None, "1/1")
after = command("python", select(["scripts/seo/audit.py"]), "1/1")
```

The corresponding Jest comparison uses `command("jest", ..., "1/1")` and the
same prebuilt offline site in both modes. Keep raw logs out of the repository.
