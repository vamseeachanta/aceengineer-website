# One engine for the public MCP server

Status: design and prototype, 2026-12-16. Prices and limits were read from the
public pages cited below on 2026-12-16.

**Answer.** Move the server to Python, built from digitalmodel and run on Google
Cloud Run (option c). Keep the public URL `https://www.aceengineer.com/api/mcp`
through a Vercel rewrite, so no client changes. Expected cost is $0 a month at
1k, 10k and 100k calls (free tier), with a worst case near $8 at 100k. A
Vercel Python function (option b) cannot hold digitalmodel: the installed
footprint is 1.2 GB against a 500 MB limit. Keeping Node with a parity suite
(option a) leaves every tool written twice. A prototype with 3 tools passes
all their golden cases on branch `desk/mcpcloud1` in digitalmodel.

## 1. Drift check: live Node server against digitalmodel

Method: each golden case (66 cases, 10 tools) was sent to the live server
(`tools/call`, Streamable HTTP POST) and the same arguments to the digitalmodel
function the port cites. Every numeric field present in both results was
compared. 48 further seeded random inputs covered the six single-function tools.
The harness and raw rows are in digitalmodel `scripts/mcp_public/drift/`.

| Tool | Cases (good + refused) | Numbers compared | Max relative difference | Over 0.1 % |
|---|---|---|---|---|
| sn_fatigue_life | 6 + 1, plus 8 random | 144 | 1.8e-16 | no |
| weather_window | 5 + 0 | 50 | 100 % (`workability_pct`) | **yes, 4 of 5 cases** |
| cathodic_protection_anode_design | 5 + 1 | 85 | 45.9 % (`final_current_output_a`) | **yes, all 5 cases** |
| decline_and_eur | 4 + 1 | 178 | 1.7e-14 | no (one string field differs) |
| bsee_production_lookup | 4 + 2 | 148 | 0 | no |
| pipe_burst | 5 + 1, plus 8 random | 15 | 0 | no |
| submerged_pipe_weight | 6 + 1, plus 8 random | 36 | 2.0e-16 | no |
| mooring_catenary | 5 + 1, plus 8 random | 45 | 0 | no |
| scatter_workability | 7 + 1, plus 8 random | 7 | 0 | no |
| stability_weight | 9 + 1, plus 8 random | 90 | 0 | no |

Findings (each over 0.1 %, or a wrong value):

1. **weather_window `workability_pct` (33 % to 100 % apart).** The port counts
   only hours inside windows at least as long as the required duration
   (`mcp-server/tools/weather-window.js:77-79`). digitalmodel counts every hour
   at or below the limit (`weather_window/workflow.py:76`). Example: reference
   case 50 % live, 75 % digitalmodel. In the half-hour case the verdict flips
   (FAIL live, PASS digitalmodel) because the target check uses the percentage.
   The port's definition is the deliberate one (golden `review_basis`).
   Window statistics agree exactly. Fix: digitalmodel should report the
   window-qualified percentage, or both under distinct names.
2. **cathodic_protection_anode_design final resistance and anode count
   (6.6 % to 45.9 %).** digitalmodel keeps the full anode length for the
   depleted anode (`cathodic_protection/anode_sizing.py:384-401`). The port uses
   0.9 L (`anode-design.js:130`). Flush anodes: digitalmodel uses a full
   cylinder and the area L x width; the port uses a semicylinder and the area
   Lw + 2(L + w)t fresh, Lw final (`anode-design.js:137-144`). The governing
   anode count changes in the 2021 coated case: 61 live, 57 digitalmodel
   (installed mass 18,910 kg against 17,670 kg). The final-current count
   differs in all four other cases. The port follows DNV-RP-B401 (2010)
   7.9.3 to 7.9.6, as recorded in `review_basis`. digitalmodel gives the fewer
   anodes. The 2010 edition label also differs ("amended April 2011" is
   missing in `cathodic_protection/_edition.py:31`).
3. **decline_and_eur `r_squared` for harmonic and hyperbolic fits.** digitalmodel
   returns a fixed placeholder 0.8 (`marine_ops/reservoir/modeling.py:506`);
   the port returns null. All rates, volumes and EUR agree to 1.7e-14.
4. **pipe_burst import.** `digitalmodel.subsea.pipeline.pipeline_pressure_workflow`
   could not be imported on its own (circular import with `pipeline_pressure`).
   Fixed on the digitalmodel branch with a lazy re-export and a test.
5. **Guards that exist only in the port** (no numeric drift, but a Python server
   must keep them): low-cycle refusal in S-N (digitalmodel returns PASS for an
   allowable count below 1e4), line shorter than the suspended arc in the
   catenary (digitalmodel returns grounded length 0), and D = 2t in burst
   (digitalmodel raises ZeroDivisionError).

`bsee_production_lookup` has no digitalmodel port. Its totals were recomputed
from the bundled CSV. For field GC478 and lease G35662 in 2024 they were also
checked against the raw OGOR-A extract in worldenergydata.

## 2. One engine: options

| | (a) Keep Node, parity suite in digitalmodel CI | (b) Python on Vercel, same domain | (c) Python on Cloud Run, URL kept by rewrite |
|---|---|---|---|
| Tools written | twice (JS port and Python) | once | once |
| Size limit against digitalmodel | none (JS bundle about 2 MB) | 500 MB uncompressed for Python [V1]. digitalmodel installed: 1.2 GB site-packages plus 45 MB package. A hand-picked set for the ten tools measured 455 MB before the MCP SDK. **Does not fit** without a curated subset, which is a new drift source | no image size limit [G2]; 1.2 GB is fine |
| Cold start | Node, small; not measured | Python: 1.0 s SDK and app, plus 2.0 s to import all ten tools' modules (1,886 modules), measured locally with compiled bytecode | same 3 s plus container start; estimated 4 to 8 s with startup CPU boost; not measured (no container host here) |
| Duration and memory | 10 s set in `vercel.json` (Hobby allows 300 s) [V1] | same | 30 s set; up to 60 min [G2] |
| Data access | bundled CSV | bundled, or Vercel Blob | bundled in the image, or object storage |
| Deploy on merge | website merge | website merge; digitalmodel merge needs a pin-bump PR | digitalmodel merge, GitHub Actions to Cloud Run (`.github/workflows/mcp-public.yml`) |
| Owner sign-up | none | none if the project is on Pro | Google Cloud account, billing account with a card [G3] |

Install note: digitalmodel does not install with plain `pip` today.
assetutilities 0.2.0 on PyPI requires `wkhtmltopdf>=0.2`, which is yanked. The
repository installs through `uv.lock`, which takes assetutilities from git. The
image does the same, then overrides `mcp>=2.3` and `idna>=3.18` for the MCP SDK
v2 (`config/deploy/mcp-public/overrides.txt`).

### Cost per month

Assumptions: 1 vCPU and 1 GiB per instance, 0.1 s billed per warm call, 5 s
billed per cold start, and responses of about 4 KB. Calculation time is under
0.1 ms per call.

| Calls a month | (a) Node + parity | (b) Vercel Python | (c) Cloud Run, request billing |
|---|---|---|---|
| 1k | $0 extra | $0 extra on Pro (inside the $20 credit [V2]) | $0: at most 5,100 vCPU-s, inside the free 180,000 vCPU-s, 360,000 GiB-s and 2M requests [G1] |
| 10k | $0 extra | $0 extra on Pro | $0: at most 51,000 vCPU-s |
| 100k | $0 extra | about $0.70 inside the Pro credit: 2.8 h active CPU at $0.128/h, about 28 GB-h at $0.0106, 0.1M invocations at $0.60/M [V2] | $0 typical (about 20,000 vCPU-s). Worst case, every call cold: 510,000 vCPU-s, (510,000 - 180,000) x $0.000024 + (510,000 - 360,000) x $0.0000025 = $8.30 [G1] |
| Fixed | none | Pro plan $20 per month [V3] if not already paid | Artifact Registry: 0.5 GiB free, then about $0.10 per GiB-month [G4]; two kept images, under $0.25. Egress: 1 GiB free in North America [G1]; 100k calls use about 0.4 GB |

Keeping one instance warm on Cloud Run removes cold starts. It costs about $47
a month with instance billing at $0.000018 per vCPU-s [G1]. That is not
recommended at these volumes.

Fly.io is a workable alternative to Cloud Run: shared-cpu-1x 1 GB costs $6.70
a month if always on. Usage is billed per second, and a card is required [F1].
Cloud Run's free tier is larger, so it is the recommendation.

The Vercel Hobby terms allow "personal or non-commercial use" only [V4]. This
applies to the whole website already, not just the MCP server.

### Recommendation and migration

1. Build tools in `digitalmodel/src/digitalmodel/mcp_public/`. Each tool module
   calls the digitalmodel function and adds only argument checks, unit renames
   and wording.
2. Deploy on every digitalmodel merge to Cloud Run (`mcp-public.yml`). The
   deploy job is skipped until the owner sets the four repository variables.
3. Port the remaining seven tools, one a day (DEVELOPMENT.md). First fix the
   three digitalmodel findings above, so the Python server keeps the
   standard-based numbers.
4. When all ten tools pass `tests/mcp_public`, replace `api/mcp.js` with a
   Vercel rewrite of `/api/mcp` to the Cloud Run URL. Rewrites to external
   origins are supported [V5]. Clients keep the same URL.
5. Until then, the Node server stays live and gets no new tools. The drift
   harness in `digitalmodel/scripts/mcp_public/drift/` is the parity check for
   the remaining ports (option a, kept only for the migration).

### Prototype status

Branch `desk/mcpcloud1` in digitalmodel:

- `pipe_burst`, `submerged_pipe_weight` and `stability_weight` are ported on
  the official MCP Python SDK 2.3.0. The server is stateless with JSON
  replies, and serves both protocol 2026-07-28 (`server/discover`) and the
  legacy `initialize` handshake [M1].
- `tests/mcp_public`: 78 tests pass. They cover all 26 golden cases for the
  three tools (from the website fixture, verbatim), exact refusal text for 5
  invalid inputs, and `input_hash` equal to the live Node server for 35 argument
  sets. Over HTTP they cover tools/list, tools/call and unknown-tool handling
  in both protocol eras.
- Not yet matched: per-IP rate limiting (use a Cloud Run or Vercel WAF limit),
  the 405 description for GET, and the JSON nesting-depth check. The SDK
  enforces the 64 KiB body limit.
- Nothing was deployed.

## 3. Data in the cloud

| Dataset (public) | Used by | Source | Size | Store |
|---|---|---|---|---|
| BSEE OGOR-A annual production by lease, field and year | `bsee_production_lookup` | US federal public data; website `mcp-server/data/` with sha256 manifest | 0.9 MB, 24,872 rows | bundle in the image |
| Sanctioned deepwater projects (megaproject table) | no tool yet | worldenergydata `data/modules/cost/curated/sanctioned_projects.csv`, public filings | 80 KB, 80 rows | bundle in the image |
| Metocean percentiles from NOAA NDBC buoys (4 Gulf stations) | future metocean tools; `weather_window` and `scatter_workability` take user data | worldenergydata `data/modules/metocean/first_set_percentiles.csv` | 12 KB derived; raw responses 209 MB (177 files) outside the repo | bundle the derived table; raw stays out |

Simplest store: bundle with the deploy. All three are under 1 MB and change
monthly or less. The image build copies each file from worldenergydata at a
pinned commit and records its sha256. The server checks the sha256 on first
load, as the Node server does now. A worldenergydata merge that changes one of
these files triggers the digitalmodel deploy (`repository_dispatch`). Object
storage (R2 at $0.0185 per GB-month from 1 January 2027, no egress charge [R1],
or Vercel Blob [V6]) is only worth it above about 100 MB, or when data changes
more often than code. Parquet suits that case.

**Not for this server:**

- Client data and family data never go to this server, its image or its
  storage (ecosystem rule 5). The image is built only from digitalmodel source
  and the public files listed above.
- The licensed API RP 2MET tables in worldenergydata are marked "not
  distributed". They are excluded too.
- No tool reads user files or makes outbound calls.

## Sources (read 2026-12-16)

- [V1] Vercel Functions limitations: https://vercel.com/docs/functions/limitations
- [V2] Vercel Functions usage and pricing: https://vercel.com/docs/functions/usage-and-pricing
- [V3] Vercel pricing: https://vercel.com/pricing
- [V4] Vercel terms, section 4: https://vercel.com/legal/terms
- [V5] Vercel rewrites: https://vercel.com/docs/rewrites
- [V6] Vercel Blob pricing: https://vercel.com/docs/vercel-blob/usage-and-pricing
- [G1] Cloud Run pricing: https://cloud.google.com/run/pricing
- [G2] Cloud Run quotas: https://docs.cloud.google.com/run/quotas
- [G3] Google Cloud free tier: https://docs.cloud.google.com/free/docs/free-cloud-features
- [G4] Artifact Registry pricing: https://cloud.google.com/artifact-registry/pricing
- [F1] Fly.io pricing: https://docs.fly.io/about/pricing
- [R1] Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing
- [M1] MCP Python SDK v2: https://py.sdk.modelcontextprotocol.io/whats-new/
