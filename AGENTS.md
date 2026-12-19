# AceEngineer website

## Objective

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

Edit public copy in `content/`. Run `npm run build` and `npm test` locally. Keep internal plans, client details and unpublished examples out of source and generated assets.

## Routing (repo-specific)

| Work type | Primary path | Validation path | Notes |
|---|---|---|---|
| Root HTML pages | `content/*.html`, rendered to root `*.html` by `npm run build` | `tests/js/build.test.js` and local preview from `dist/` | Edit `content/` first for generated pages. Root HTML files are checked-in deploy artifacts for this repo. |
| Blog pages | `content/blog/` and `blog/` | `tests/js/demo-links.test.js` where links/sitemap are affected | Use live site copy and approved issue scope as canonical source. |
| Case studies | `content/case-studies/` and `case-studies/` | targeted build/link checks | Keep client-facing claims grounded in public evidence. |
| Calculators | `content/calculators/`, `calculators/`, `assets/js/` | `tests/js/*calculator*.test.js` | Calculator logic belongs in shared JS assets, not inline page-only copies. |
| Scripts and data refresh | `scripts/`, `config/`, `assets/data/` | `tests/python/` with `uv run pytest` | Python commands use `uv run`; do not use bare `python3` for new validation. |
| Repo docs and routing | `docs/README.md`, `docs/maps/aceengineer-website-operator-map.md` | `uv run pytest tests/docs -k routing_surfaces` | These are the trusted routing surfaces for issue work. |

Canonical docs entry point: `docs/README.md`.

Operator map: `docs/maps/aceengineer-website-operator-map.md`.

## Engineering reports and articles

- Write plain engineering English. State each result with its criterion and source. No selling, no superlatives, no question-style sentences.
- The executive summary stands alone. A reader who stops there has the question, the result and the recommendation. It makes no reference to a later section, and carries at most one line that points to the full report.

## How to verify

Run the routing-surface guard after changing repo navigation or deployment docs:

```bash
uv run pytest tests/docs -k routing_surfaces
```
