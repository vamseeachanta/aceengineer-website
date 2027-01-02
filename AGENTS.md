# AceEngineer website

## Objective

The Deckhand MCP and the site. Every tool returns inputs, method, code spread, warnings and sources; the user's AI writes the report. Life-cycle tool #543, 50-call counter #544.

- Serves: More useful MCP tools; Every tool proven right; Reach
- Measure: Live tools; merged-to-live time; calls per user (from January).
- Ecosystem objective: watch real-world work, help with the Deckhand MCP, reach people, do the work, offer paid support, and improve every cycle.
- Seamless rule: each repository states what it hands to the next layer and one measure. Work that moves neither this repository's measure nor an ecosystem objective's measure waits.

## This repository

- This repo is the public site https://aceengineer.com and the read-only AceEngineer MCP server (`api/mcp.js`, `mcp-server/`, `plugins/aceengineer/`).
- It serves engineers and their AI agents who need offshore and pipeline calculations with a stated method, code clause and validity range.
- The engineering reaches people as MCP tools at `https://www.aceengineer.com/api/mcp` (install: `docs/mcp/INSTALL.md`; exposure stages: `docs/mcp/EXPOSURE.md`) and as site pages. Vercel builds `main`, so a merge is a release.

## How to pick work

- Take the highest-priority open issue labelled `agent-ready` (priority:high, then medium, low; oldest first) that no open PR and no `pump/*` or `desk/*` branch references.
- One issue per PR. Write or update the tests the change touches and run the fast check below. Never merge.
- Agents never publish or edit blog posts or site pages (`content/**` copy, `blog/`, case studies) without an owner-approved issue (`status:plan-approved`).
- MCP tool work follows `docs/mcp/DEVELOPMENT.md` (proposed in PR #282): one tool per PR; digitalmodel is the engine (the tool names its function in `portedFrom` and adds only argument checks, unit renames and warnings); golden cases come from digitalmodel or a hand calculation, never from the tool; the parity suite (`npm run test:mcp-parity`) covers the tool; run `npm run mcp:smoke` against the live URL after deploy.
- If an issue turns out to need an owner decision, credentials, paid services or installs, comment on it, remove `agent-ready` and take the next one.
- Fast check before every PR (64 s on 4 cores on 19 Dec 2026; under 3 minutes): `npm ci && npm test && npm run test:mcp-parity && uv run --extra dev pytest tests/python tests/docs -q`. `npm test` builds the site first.

Standing rules: the 10 rules in fleet-ops `harness/AGENTS.md`. This file adds only what is specific to this repo.

Edit public copy in `content/`. Never edit or commit `dist/`. Keep internal plans, client details and unpublished examples out of source and generated assets.

## Routing (repo-specific)

| Work type | Primary path | Tests |
|---|---|---|
| Root pages | `content/*.html`, shared parts in `content/partials/` | `tests/js/build.test.js` |
| Blog pages | `content/blog/` | `tests/js/demo-links.test.js`, `tests/js/metadata.test.js` |
| Case studies | `content/case-studies/` | `tests/js/case-study-build.test.js` |
| Calculators | `content/calculators/`; logic in `assets/js/`, never inline page copies | the Jest test named after the calculator, for example `npv-calculator.test.js` |
| MCP server | `api/mcp.js`, `mcp-server/`, `plugins/aceengineer/` | `tests/js/mcp-server.test.js`, `npm run test:mcp-parity` |
| Scripts and data refresh | `scripts/`, `config/`, `assets/data/`, `data/` | `tests/python/` with `uv run pytest` |
| Release packages in progress | `.planning/dhc1/` | `tests/js/lng-export-terminals.test.js` reads part of it |

Docs index: `docs/README.md`. Full operator map: `docs/maps/aceengineer-website-operator-map.md`.

## Writing

- Plain engineering English. State each result with its criterion and source. No selling, no superlatives, no question-style sentences, titles and headings included (see `docs/article-standard.md`).
- The executive summary stands alone: the question, the result and the recommendation. It refers to no later section and carries at most one line that points to the full report.
- Engineering articles follow `docs/article-standard.md` (short factual title, summary with one graphic, tool first, lettered appendices, references last) and use the shared parts in `docs/article-parts.md`.
- Newsletter and article work: read fleet-ops `docs/newsletter-playbook.md` first. Pages follow `docs/seo-metadata.md`.

## PR check

`.github/workflows/ci.yml` runs these on every pull request:

```bash
npm ci && npm run build
npm run validate:registry && npm run test:claims && npm run test:mcp-parity
uv run --no-project python scripts/seo/audit.py --check
NODE_OPTIONS=--max-old-space-size=6144 npm test
uv sync --extra dev
uv run python scripts/maintenance/verify_repo_structure.py
uv run pytest tests/python tests/docs
```

After a change to navigation or deployment docs, `uv run pytest tests/docs -k routing_surfaces` is the quick check.
New top-level paths must be listed in `config/repo_structure.yml`. Visual baselines are generated in CI only (`README.md`).
