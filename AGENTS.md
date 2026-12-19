# AceEngineer website

Standing rules: the 10 rules in fleet-ops `harness/AGENTS.md`. This file adds only what is specific to this repo.

Purpose: the public site https://aceengineer.com and its read-only MCP server. Vercel builds `main` and publishes `dist/`, so a merge to `main` is a release.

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

- Plain engineering English. State each result with its criterion and source. No selling, no superlatives, no question-style sentences.
- The executive summary stands alone: the question, the result and the recommendation. It refers to no later section and carries at most one line that points to the full report.
- Newsletter and article work: read fleet-ops `docs/newsletter-playbook.md` first. Pages follow `docs/seo-metadata.md`.

## PR check

`.github/workflows/ci.yml` runs these on every pull request:

```bash
npm ci && npm run build
npm run validate:registry && npm run test:claims && npm run test:mcp-parity
uv run --no-project python scripts/seo/audit.py --check
NODE_OPTIONS=--max-old-space-size=6144 npm test -- --runInBand
uv sync --extra dev
uv run python scripts/maintenance/verify_repo_structure.py
uv run pytest tests/python tests/docs
```

After a change to navigation or deployment docs, `uv run pytest tests/docs -k routing_surfaces` is the quick check.
New top-level paths must be listed in `config/repo_structure.yml`. Visual baselines are generated in CI only (`README.md`).
