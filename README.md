# AceEngineer website

This repository builds https://aceengineer.com: the company pages, the blog, case studies, newsletters, engineering calculators, data-backed reports and a read-only MCP server. Vercel builds `main` and publishes `dist/`, so merging a pull request to `main` releases it.

## Objective

The Deckhand MCP and the site. Every tool returns inputs, method, code spread, warnings and sources; the user's AI writes the report. Life-cycle tool #543, 50-call counter #544.

- Serves: More useful MCP tools; Every tool proven right; Reach
- Measure: Live tools; merged-to-live time; calls per user (from January).
- Ecosystem objective: watch real-world work, help with the Deckhand MCP, reach people, do the work, offer paid support, and improve every cycle.
- Seamless rule: each repository states what it hands to the next layer and one measure. Work that moves neither this repository's measure nor an ecosystem objective's measure waits.

## Use Deckhand, the MCP server

Deckhand is the public, read-only MCP server of this repository: offshore, subsea and pipeline calculations with the method, code clause and validity range of each result. No sign-in. URL: `https://www.aceengineer.com/api/mcp` (Streamable HTTP).

| Client | Command |
|---|---|
| Claude Code | `claude mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp` |
| OpenAI Codex CLI | `codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp` |
| Gemini CLI | `gemini mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp` |
| claude.ai, Claude Desktop, ChatGPT, other clients | [docs/mcp/INSTALL.md](docs/mcp/INSTALL.md) |
| Any of these, with nothing sent out | `npm run mcp:local` from a clone ([docs/mcp/LOCAL.md](docs/mcp/LOCAL.md)) |

Table 1. Connect a client

To check it, ask: "Use Deckhand to find the tension in each leg of two identical slings carrying a centered 100 kN load at 30 degrees from vertical." The expected answer is 57.735 kN per leg. `npm run mcp:smoke` calls each tool once against the live server.

The tool list comes from the tool modules, so it is not repeated here. `tools/list` and the [/mcp page](https://www.aceengineer.com/mcp/) give it. [docs/mcp/tools/](docs/mcp/tools/) has one page per tool with its inputs, limits and a worked example. The server is described in [mcp-server/README.md](mcp-server/README.md).

## Change a page

1. Work in a branch. Edit the source in `content/` or `assets/`. Never edit `dist/`.
2. Build the site: `npm ci && npm run build`.
3. Preview it: `npm run serve`.
4. Run the tests: `npm test`.
5. Open a pull request. CI runs the full check (`.github/workflows/ci.yml`).
6. After the merge, check the live page.

Node 20 is the CI version. Python work uses `uv`: run `uv sync --extra dev`, then `uv run pytest tests/python tests/docs`.

## Navigation and reachability

Link each new page from a related hub using a regular HTML anchor. The shared menu marks the exact current link with `aria-current="page"`. For a page outside its section directory, set a front-matter value such as `navSection: capabilities` to highlight that section.

Run `npm test -- --selectProjects reachability` to build and crawl from the homepage. The [reachability test](tests/js/reachability.test.js) checks every built HTML file and separately follows links in main content. Its `unlisted` allowlist requires an exact path and a reason. It includes the `noindex` exclusions from [build.js](build.js) and four outreach pages intended for direct sharing. The outreach pages remain in the sitemap.

## Layout

| Path | What it holds |
|---|---|
| `content/` | Page sources: root pages, `blog/`, `case-studies/`, `calculators/`, `newsletter/`, `reports/`, shared `partials/` |
| `assets/` | Styles, scripts, images, fonts and the data files the pages load |
| `build.js` | The site build. It writes `dist/`, the sitemap, `llms.txt` and `llms-full.txt` |
| `api/`, `mcp-server/`, `plugins/` | The public MCP server and its client set-up ([details](mcp-server/README.md)) |
| `config/`, `data/` | Capability registry, public report list, SEO standards and stored data snapshots |
| `scripts/` | Data refresh, figure builders, checks and SEO audit |
| `tests/` | `js/` (Jest), `python/` and `docs/` (pytest), `parity/` (MCP against digitalmodel), `visual/` (Playwright) |
| `docs/` | Working notes for maintainers ([index](docs/README.md)) |

Documentation:

- [Operator map](docs/maps/aceengineer-website-operator-map.md): which files and tests go with each kind of change.
- [Deployment guide](docs/DEPLOYMENT_GUIDE.md): release build, sloshing data publication and rollback.
- [Architecture](docs/WEBSITE_ARCHITECTURE.md) and [page metadata rules](docs/seo-metadata.md).

## Hosting

| Item | Value |
|---|---|
| Host | Vercel, set up in `vercel.json` |
| Build command | `NEWSLETTER_DEPLOY_CHECK=1 npm run build` |
| Domain | aceengineer.com, DNS at GoDaddy |
| Nightly rebuild | `.github/workflows/nightly-rebuild.yml`, 07:17 UTC, when the deploy hook secret is set |
| Contact form and `/mcp/` tool idea form | web3forms.com |

## Visual regression tests

Jest shows that the site builds and validates. It does not show that a page looks right. `npm run test:visual` compares screenshots of the built site with baselines in `tests/visual/__screenshots__/`, at 1280 × 900 and 375 × 812 pixels.

Baselines come from CI only. Fonts differ between a local machine and the CI container, so a local failure is a reason to look at the CI result, not evidence of a fault. The `visual` job does not block a merge (`continue-on-error: true`).

To update a baseline for an intended change:

1. Push the branch. The `visual` job uploads a `visual-regression-report` artifact with the differences and the new screenshots.
2. Check that every difference is intended.
3. Copy the new PNG files from the artifact over `tests/visual/__screenshots__/`. Commit them with the reason for the change.

Do not commit the result of `npm run test:visual:update`. It uses the local browser and does not match CI.
