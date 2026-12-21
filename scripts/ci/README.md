# Main health and workflow times

JavaScript builds the site alongside the job that supplies Python and Playwright. Both use full Git history for sitemap dates and the same offline inputs. Jest reuses its job's build. Playwright runs on main, nightly and on [manual CI runs](../../README.md#visual-regression-tests). Changes to the damping page or its generator require reproducible public inputs. The LNG article test checks its generated blocks.

Expect about 2–3 minutes per PR or nightly check. Artifact transfer and the browser job can dominate elapsed time. The live check retains its retry on the scheduled run.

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

## Pull request timing estimate, 21 December 2026

The projected CI median is **152.5 s** with full Jest and **107 s** with [#499](https://github.com/vamseeachanta/aceengineer-website/pull/499). The target is 120 s. The hosted median after these changes is not established.

The sample covers 30 distinct PR heads with the single full Jest job, from [run 50663399094](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50663399094) through [run 50732232295](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50732232295). It excludes the two runs with parallel Jest jobs. The median offline build step took 4.5 s. JavaScript waited 35.5 s to start. Playwright took 136.5 s including container setup and finished 176 s after workflow creation.

| PR jobs | Full Jest | With #499 |
|---|---:|---:|
| Original schedule | 187.5 s measured | 177 s estimated |
| Defer Playwright only | 184.5 s | 134.5 s |
| Also start JavaScript immediately | 152.5 s | 107 s |

For each run, use the Actions job and step timestamps. Count from workflow creation through the end of the offline build step, then add the time from the end of the JavaScript artifact download to job completion. This assumes the parallel runner has the same queue and setup time as the build runner. Take the latest finish among the remaining jobs, including this new JavaScript time. Add the original delay from the last job to workflow completion. Sort the 30 results and average the middle two.

The #499 estimates replace each Jest step with 72 s and add 12 s for discovery to the Python job, both from [one draft run](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50734364807). In that run Playwright finished at 170 s, JavaScript at 129 s and Python at 74 s. Replaying the new schedule gives 20 s through the build plus 83 s after download plus 1 s to close the workflow, or 104 s. Queue times and Jest duration can vary.
