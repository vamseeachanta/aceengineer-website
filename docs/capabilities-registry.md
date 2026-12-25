# Capability registry (`config/capabilities.yaml`)

The registry is the **single source of truth** for the HF-backed capability pages on
aceengineer.com. The website is a *function of this file*: `build.js` reads it at build
time, pulls each dataset from the Hugging Face **datasets-server** `/rows` API, and
renders one indexable page per capability under `/capabilities/`.

> **The going-forward contract.** Adding a new algorithm to the website is two steps:
> 1. **Publish** its results as a Hugging Face dataset (use the
>    [`hf-dataset-publishing` skill](https://github.com/vamseeachanta/worldenergydata/blob/main/.claude/skills/hf-dataset-publishing/SKILL.md) in `worldenergydata`).
> 2. **Register** it — add one entry to `config/capabilities.yaml`.
>
> CI validates every entry (see [C7](https://github.com/vamseeachanta/aceengineer-website/issues/54)).
> No per-algorithm website code is required.
>
> Epic: workspace-hub #3485.

## Why Hugging Face + build-time

- The datasets-server `/rows` and `/splits` endpoints are **public, CORS-enabled, and
  need no auth** — the static site pulls data with no backend and no secrets.
- Fetching at **build time** bakes SEO-indexable static pages, keeps the site fast, and
  makes it **resilient to HF downtime** (a committed last-good snapshot survives an
  outage — see [C2](https://github.com/vamseeachanta/aceengineer-website/issues/50)).
- Freshness comes from **rebuild-on-publish**: publishing a dataset pings a Vercel Deploy
  Hook (C5, workspace-hub #3488; the trigger is `trigger_deploy_hook()` in worldenergydata's
  `scripts/hf/save_results_to_hf.py`). An optional
  client-side "refresh to latest" is progressive enhancement only
  ([C6](https://github.com/vamseeachanta/aceengineer-website/issues/53)).

## Schema

```yaml
version: 1
capabilities:
  - id: <kebab-case>          # required · stable URL slug → /capabilities/<id>
    title: <string>           # required · unique, SEO-friendly page title
    domain: worldenergy|digitalmodel   # required
    summary: <string>         # required · one sentence
    hf_dataset: <owner/name>  # required · Hugging Face dataset id
    provenance_url: <url>     # required · source repo/report
    status: live|pending|withheld      # required
    primary_config: <config>  # required · table whose headline stat is on the card
    related_standards: [<slug>...]    # optional · page slugs from config/seo/standards.yaml
    tables:                   # required · one or more
      - config: <config>              # required · HF dataset config (table) name
        label: <string>               # required · section label
        viz: table|bar|line|map       # required
        highlight_columns: [<col>...] # required · must exist in the table
    withheld_columns: [<col>...]      # optional · never surfaced; CI blocks them
    data_limits: <string>     # required · honest coverage/limitations disclosure
```

### `status` semantics

| status     | rendered? | behavior |
|------------|-----------|----------|
| `live`     | yes       | full page with real HF data |
| `pending`  | placeholder | visible "— pending" card linking to `provenance_url` (never a silent gap) |
| `withheld` | no        | entry kept for the record but not surfaced (e.g. data-correctness hold) |

## Validation

`scripts/validate-capabilities.js` performs **offline structural** validation
(required fields, enum values, unique ids, `highlight_columns` not in
`withheld_columns`). Run it locally:

```bash
npm run validate:capabilities
```

**Online** resolution — that every `hf_dataset` and `config` actually resolves via the
datasets-server `/splits` API, and that no `withheld_columns` leak into rendered output —
is enforced in CI by [C7](https://github.com/vamseeachanta/aceengineer-website/issues/54).

### Figures must come from the registry

`npm run check:provenance` (`scripts/check-capability-provenance.js`) reads the built pages
under `dist/capabilities/`. CI runs it through the `capability-provenance` Jest project. It
works offline from the committed snapshots. A page fails when:

- a table, SVG chart or inline script holds 10 or more figures that differ from what the
  registered snapshot renders to. One changed cell is enough to fail a registered table;
- a Dataset `distribution.contentUrl` is not a registered dataset, is not that page's
  dataset, or has no snapshot under `data/hf-cache/`;
- a live, dataset-backed capability has no page, or its page has no `contentUrl`.

To fix a failure, publish the data to Hugging Face and register it. Do not paste it into the
page. Two pages are built outside the registry tables, and each is compared with its own
snapshot: `dc-drilldown.html` (`dc_bores`) and the chart on `dc-qaqc-hub.html`
(`dc_development_summary`). After a refresh changes `delta_days`, update that chart in
`scripts/templates/dc-qaqc-hub.html`.

The check does not cover figures in sentences and tiles, blocks of fewer than 10 figures,
figures in a separate `.js` file, or pages outside `/capabilities/`. Run it on a default
build: with `HF_FETCH=1` the pages can be newer than the snapshots.

## Data refresh (C2)

Data flows through a **snapshot layer** so builds are deterministic and outage-proof:

- **`npm run refresh:hf`** — live-fetches every non-withheld capability's tables from the
  datasets-server `/rows` API and writes committed snapshots under `data/hf-cache/`
  (`<owner>__<name>__<config>.json`, byte-stable, no timestamps). Run it locally or on a
  schedule / from the C5 deploy hook, then commit the changed JSON. Exits non-zero if any
  table fails, and leaves existing snapshots untouched on failure.
- **`npm run build`** — hydrates each table from those snapshots **offline by default**
  (deterministic, no network). Set **`HF_FETCH=1`** to fetch live at build time (Vercel
  production does this via the deploy hook); the snapshot remains the fallback, so a build
  never fails because Hugging Face is slow or down.

The default fetch limit is 100 rows per table. Charts use the available rows.
Tables preview up to 50 rows and link to the full dataset on Hugging Face.

## Adding a capability (checklist)

1. Publish the dataset to `aceengineer/<repo>-<projection>` (public) via the
   [`hf-dataset-publishing` skill](https://github.com/vamseeachanta/worldenergydata/blob/main/.claude/skills/hf-dataset-publishing/SKILL.md) in `worldenergydata`.
2. **Sanity-check the numbers** before publishing — "faithful to source" ≠ "correct"
   (lesson from worldenergydata#971).
3. Add an entry here with accurate `highlight_columns` (copy real column names from the
   dataset's `/rows` response).
4. `npm run validate:capabilities` → green. Run `npm run refresh:hf`, commit the snapshot,
   then `npm run build && npm run check:provenance` → green.
5. Open the PR; CI resolves the dataset and blocks withheld columns.
