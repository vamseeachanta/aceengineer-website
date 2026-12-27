# One engine for the public MCP server: decision record

Status: decided. Assessed on 16 Dec 2026 and recorded on 25 Dec 2026.

**Decision.** The public server stays the Node server in this repository
(`api/mcp.js`, `mcp-server/`), with digitalmodel as the engine of record
(option a). Each engineering tool names the function it ports in
`portedFrom`, and `portedPackage` names the package when it is not
digitalmodel. On main at `9d90b244` (94 tools): 84 port digitalmodel, 4 port
worldenergydata (`bsee_lease_history`, `cash_flow_value`,
`cost_escalation_factor`, `cost_scope_crosscheck`) and 1 ports assethold
(`asset_class_value_anchor`). The parity suite (`npm run test:mcp-parity`)
checks each port against its own package's main branch, from
`tests/parity/mcp-parity/`, `mcp-parity-worldenergydata.json` and
`mcp-parity-assethold.json`. Five tools port nothing (`portedFrom: []`):
`bsee_production_lookup` reads a bundled BSEE production snapshot, and
`code_values_needed`, `deckhand_status`, `find_tool` and `write_report`
calculate no engineering. The development loop is in
[DEVELOPMENT.md](DEVELOPMENT.md). The public URL stays
`https://www.aceengineer.com/api/mcp`.

A Python server built from digitalmodel (option c, Cloud Run) was prototyped
in digitalmodel pull request
[#4735](https://github.com/vamseeachanta/digitalmodel/pull/4735). It was closed
unmerged on 21 Dec 2026. The comparison that closed it is digitalmodel
[#5581](https://github.com/vamseeachanta/digitalmodel/pull/5581)
(`docs/qa/2026-12-21-mcp-4735.md`): the 23 golden inputs of its three tools
(pipe_burst 6, submerged_pipe_weight 7, stability_weight 10) are covered by
the website fixtures, and its test suite could not run because three spec
files were never committed. No Python server, drift harness or deploy
workflow from that prototype exists on digitalmodel main.

## Options assessed on 16 Dec 2026

| | (a) Node, parity suite against digitalmodel | (b) Python on Vercel | (c) Python on Cloud Run, URL kept by a Vercel rewrite |
|---|---|---|---|
| Tools written | twice (JS port and Python) | once | once |
| Size against digitalmodel (1.2 GB installed) | no limit reached (JS bundle about 2 MB) | over the 500 MB Python limit, but inside the 5 GB limit of Large functions (Beta, needs fluid compute with Active CPU) [V1] | no image size limit [G2] |
| Cold start | small, not measured | about 3 s measured locally (SDK and the ten tools' modules) | the same plus container start, not measured |
| Owner sign-up | none | none on Pro | Google Cloud billing account [G3] |

On 16 Dec, (b) was ruled out on the 500 MB limit alone. That was wrong: the
same page [V1] offers 5 GB for Large functions, so digitalmodel fits. Option
(b) was still not taken, because a Python server of any kind was superseded
by option (a) on 21 Dec, and a Beta limit would carry the release.

### Cost per month at 100k calls

Assumptions: 1 vCPU per instance, with 2 GB on Vercel (its smallest fluid
compute size, 2 GB / 1 vCPU [V4]) and 1 GiB on Cloud Run; 0.1 s billed per
warm call, 5 s per cold start, no overlapping calls, responses of about 4 KB.

- (a) Node: no cost beyond the existing Vercel project.
- (b) Vercel Python: active CPU 100,000 x 0.1 s = 10,000 s = 2.78 h
  x $0.128 = $0.36; memory 2.78 h x 2 GB = 5.56 GB-h x $0.0106 = $0.06;
  invocations 0.1M x $0.60 = $0.06 [V2]. About $0.47 (0.3556 + 0.0589 + 0.06
  = 0.4744), inside the $20 included credit of Pro [V3]. Cold starts are
  not counted; memory is billed while a request is in flight [V2].
- (c) Cloud Run, request billing: $0 typical. Every call cold, boost off:
  100,000 x 5.1 s = 510,000 vCPU-s, so
  (510,000 - 180,000) x $0.000024 + (510,000 - 360,000) x $0.0000025 = $8.30
  [G1]. This assumes startup CPU boost off. With boost on, Google bills the
  boosted CPU (2 vCPU at a 1 vCPU limit) for start-up and the 10 s after it
  [G4]. CPU and memory are billed over the same billable time [G1]. Start-up
  and the call only (the call falls inside the 10 s, so it is boosted):
  100,000 x (5 x 2 + 0.1 x 2) = 1,020,000 vCPU-s, so
  (1,020,000 - 180,000) x $0.000024 + (510,000 - 360,000) x $0.0000025
  = $20.54. Including the whole 10 s after start: 100,000 x 15 x 2
  = 3,000,000 vCPU-s and 100,000 x 15 x 1 = 1,500,000 GiB-s, so
  (3,000,000 - 180,000) x $0.000024 + (1,500,000 - 360,000) x $0.0000025
  = $70.53. The every-call-cold month is therefore about $21 to $71 with
  boost on. One instance kept warm
  instead, on instance billing, costs
  (2,592,000 - 240,000) x $0.000018 + (2,592,000 - 450,000) x $0.000002
  = $46.62, about $47 [G1].

## Drift check of 16 Dec 2026, and what changed since

The live Node server and a Python reference for each of 10 tools were given
the same golden inputs (66 cases) on 16 Dec. For nine tools the reference was
the digitalmodel function the tool ports. For `bsee_production_lookup`,
which ports nothing, the harness recomputed production from the BSEE CSV
itself; that was a data check, not a digitalmodel comparison, and the parity
suite on main does not compare that tool. The harness was on the closed
prototype branch and is not on any main branch, so the comparison cannot be
rerun as it stood. The parity suite on main replaces it for the ported tools.
Findings of that day:

1. **weather_window `workability_pct`.** On 16 Dec, digitalmodel counted
   every hour at or below the limit, while the port counted only hours inside
   windows at least the required duration. Fixed in digitalmodel by
   [#5011](https://github.com/vamseeachanta/digitalmodel/pull/5011) (merged
   19 Dec): `workability_pct` is now the window-qualified share, and
   `calm_hours_pct` gives the other one.
2. **cathodic_protection_anode_design final resistance and anode count.**
   On 16 Dec, digitalmodel kept the full anode length for the depleted anode,
   where the port uses 0.9 L (`mcp-server/tools/anode-design.js`), and the
   two treated flush-mounted anodes differently. In the 2021 coated case the
   governing count was 61 in the port and 57 in digitalmodel. The #5581
   comparison found that this difference did not recur on the fields its
   adapters compare.
3. **decline_and_eur `r_squared`, harmonic case.** On 16 Dec, digitalmodel
   returned a fixed 0.8 for the harmonic fit, and the port returned null.
   Rates, volumes and EUR agreed. Both were fixed on 18 Dec: digitalmodel
   [#4814](https://github.com/vamseeachanta/digitalmodel/pull/4814) computes
   `r_squared` from the fit residuals, and this repository's
   [#308](https://github.com/vamseeachanta/aceengineer-website/pull/308) does
   the same in the port.
4. **Guards only in the port.** Line shorter than the suspended arc in the
   catenary, and D = 2t in burst. The S-N low-cycle case is no longer a
   refusal: since [#453](https://github.com/vamseeachanta/aceengineer-website/pull/453)
   (20 Dec), below 1e4 cycles the tool gives the number, a warning and no
   PASS (`MIN_CURVE_CYCLES` in `mcp-server/tools/sn-fatigue-life.js`).

## Sources

All sources were read on 25 Dec 2026, except [V4], read on 27 Dec 2026.

- [V1] Vercel Functions limitations: https://vercel.com/docs/functions/limitations
- [V2] Vercel Functions usage and pricing: https://vercel.com/docs/functions/usage-and-pricing
- [V3] Vercel pricing: https://vercel.com/pricing
- [V4] Vercel Functions memory and CPU sizes: https://vercel.com/docs/functions/configuring-functions/memory
- [G1] Cloud Run pricing: https://cloud.google.com/run/pricing
- [G2] Cloud Run quotas: https://docs.cloud.google.com/run/quotas
- [G3] Google Cloud free tier: https://docs.cloud.google.com/free/docs/free-cloud-features
- [G4] Cloud Run CPU limits and startup CPU boost: https://docs.cloud.google.com/run/docs/configuring/services/cpu
