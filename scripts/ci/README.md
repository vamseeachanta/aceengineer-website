# Main health and workflow times

The seven-day PR check median was 158.5 seconds across 186 pull requests against a target of 120 seconds. Visual regression ran longest on 106 PRs that exceeded the target. The hosted median after this change is not established. Repeat the seven-day measurement from the first check start to the last check finish for each completed PR.

## Visual checks on 21 December 2026

PRs compare the merge commit with its base. The diff includes both names after a rename. [The selector](../../tests/visual/selection.js) matches pages and shared inputs to screenshots and link contrast checks. Shared navigation, global styles and unknown inputs select all pages. Missing or invalid diffs run the full suite. Main, nightly and manual runs also run every check.

Navigation, chart, newsletter, theme and focused contrast tests still run on every PR. Playwright discovery on the offline build gave these counts across both viewports. Before selection, Playwright listed 140 tests including 92 screenshots for each row.

| Change | Tests after | Screenshots after |
|---|---:|---:|
| Documentation only | 46 | 0 |
| Home page | 56 | 8 |
| Shared service template | 96 | 48 |
| Shared navigation or full run | 140 | 92 |

Run `npm run build` and `npm run test:visual -- --list --reporter=list` for the full inventory. To reproduce a PR selection, set `VISUAL_CHANGED_FILES` to a file containing the NUL-separated output of `git diff --name-only --no-renames -z BASE HEAD`.

## Caches

Main saves the official Playwright image with its browsers and fonts. Runners pull the image on a cache miss. The offline site cache uses the runner platform, Node version, UTC day and last commit affecting build inputs. The date covers capability timestamps and the revision covers sitemap history. Python and visual jobs share the build job's artifact. Each JavaScript shard starts with the build job, restores the same cache key and builds on a miss. Only the build job saves the cache. MCP parity runs independently.

Across three local trials, the median offline build took 3.07 seconds. Restoring the same files from a local Zstandard tar archive took 0.06 seconds. Directory comparisons matched in every trial. These times exclude dependency setup and network transfer. Hosted cache savings are not established.

## JavaScript alongside the build, 25 December 2026

Starting both Jest shards with the build job gives an estimated PR median of **149 s**, against **170 s** measured. The hosted median after this change is not established.

The sample is all 23 completed PR runs of `ci.yml` with the cache, selected visual checks and two Jest shards, from [run 50959990355](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50959990355) on 22 December through [run 51729693316](https://github.com/vamseeachanta/aceengineer-website/actions/runs/51729693316) on 25 December. Each run had a distinct head and one attempt. Every run missed the site cache. A JavaScript shard finished last in 19 runs and Playwright in 4. The first shard waited a median of 44 s to start. The build step took 4–6 s.

| PR runs | Median (s) | Range (s) |
|---|---:|---:|
| Measured, creation to completion | 170 | 130–284 |
| Estimate with JavaScript starting immediately | 149 | 112–254 |

For each shard, take the end of the build job's cache step after workflow creation. Add the shard's own `npm ci` time, the build step time on a miss, and the time from the end of the shard's artifact download to its completion. Take the latest finish among this and the unchanged jobs, then add the run's original 0–1 s closing delay. The median per-run saving is 21 s. Playwright then sets the end of most runs. The estimate assumes the shard runner starts as soon as the build runner. Each shard now spends one full-history checkout and one build step more, and no artifact download.

Before #504 and #506, with a single Jest job and the full Playwright suite on every PR, 30 runs from [run 50663399094](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50663399094) through [run 50732232295](https://github.com/vamseeachanta/aceengineer-website/actions/runs/50732232295) had a measured median of 187.5 s. The same method estimated 152.5 s for starting JavaScript immediately. That schedule no longer exists.

## Main health

The nightly rebuild runs CI alongside the deployment hook. The scheduled live check retains its retry. Changes to the damping page or its generator require reproducible public inputs. The LNG article test checks its generated blocks.

Run `python3.12 scripts/ci/main_health.py` with GitHub CLI access. The command prints one JSON record. Exit 0 requires successful push workflows at the current main commit and a successful scheduled run started within 36 hours. This allows 12 hours for scheduling delays. Exit 1 includes incomplete checks and lookup errors. Both normal and `--dry-run` modes are read-only. The log lists test identifiers found in failed job logs, which can be incomplete after a timeout or log expiry. The nightly commit may differ from the current commit.

## Before the changes on 20 December 2026

Sampled up to 30 latest runs per workflow with `gh api repos/{owner}/{repo}/actions/workflows/FILE/runs?per_page=30`. Times in seconds include queueing, from `created_at` to `updated_at` for completed runs excluding skips and cancellations. Shares use all sampled runs. Failed job steps and selected logs identify causes. Cancellation events show which trigger was affected.

| Workflow | Runs | Median (s) | Slowest (s) | Cancelled | Failed | Observations |
|---|---:|---:|---:|---:|---:|---|
| `ci.yml` | 30 | 150.5 | 249 | 0 (0.0%) | 1 (3.3%) | Jest mooring line loss test. |
| `mcp-live-smoke.yml` | 22 | 119.5 | 253 | 0 (0.0%) | 11 (50.0%) | Live endpoint smoke test still failed after retry. |
| `mcp-smoke.yml` | 16 | 21 | 90 | 0 (0.0%) | 11 (68.8%) | Live tool list and tool calls failed. |
| `nightly-rebuild.yml` | 30 | 6 | 373 | 0 (0.0%) | 0 (0.0%) | No failures recorded. |

For pull requests alone, `ci.yml` finished 22 runs with a median of 149 seconds and a maximum of 249 seconds.

[Reusable workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations) set timeouts on each executing job.

## Jest duration balancing

CI uses two duration-balanced shards and the full discovery from package.json.
The CI configuration removes only the local build prerequisite, since each CI
shard builds or restores the offline site first. Registry, claims and SEO gates run once on the first shard.
The coverage guard compares normal Jest discovery with both shard listings and
fails for missing, extra or duplicate files. Python and docs selection is unchanged.

`jest-times.json` retains historical millisecond estimates from the proposed
sharding change; these are scheduling hints, not current performance claims.
New suites receive a one-second estimate and still run. Refresh estimates from
passing Jest JSON results using repository-relative paths and endTime minus
startTime. Never commit raw results containing absolute paths.

Run `node scripts/ci/check-jest-shards.cjs 2` with dependencies present to check
the partition, and `node --test scripts/ci/check-jest-shards.test.cjs` for the
standalone guard and assignment regressions. No hosted speedup is claimed yet.
