# Main health and workflow times

Main already had independent runs. The deployed endpoint can fail even when the proposed code passes. The hook refreshed production without running the test suite nightly. Three jobs built separate copies and Jest built again. The jobs now share one offline build. The existing nightly schedule also runs CI. Changes to the damping page or its generator require reproducible public inputs. The LNG article test already checks its generated blocks.

The PR target is two minutes. Hosted wall time after the Jest split is not established. Artifact transfer and the browser job can dominate elapsed time. The live check retains its retry on the scheduled run.

## Jest split

PRs run every discovered Jest file except the slow files listed in [jest_shards.py](jest_shards.py). New suites start in the fast shard. Pushes to main, the nightly workflow and manual runs use unfiltered Jest. Local `npm test` still builds the site and runs everything.

The Python job runs `check` in parallel with the JS job. It compares the files listed by Jest for both shard commands with the default `jest --listTests` inventory. Empty shards, missing or unexpected files, repeated selections and stale slow paths fail the check.

Run from the repo root with the locked dependencies available. Only the test runs need the offline build.

```bash
export UV_PYTHON=3.12 NODE_OPTIONS=--max-old-space-size=6144
uv run --no-project python scripts/ci/jest_shards.py check
HF_FETCH=0 npm run build
time uv run --no-project python scripts/ci/jest_shards.py fast
time uv run --no-project python scripts/ci/jest_shards.py slow
time uv run --no-project python scripts/ci/jest_shards.py full
```

The four deferred files each took over ten seconds in the local full run on 21 December 2026. They cover metadata, MCP properties, MCP reports and commercial copy. The PR still runs the SEO audit, MCP parity and public claim checks.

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
