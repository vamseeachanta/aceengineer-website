# AceEngineer website

This repository builds https://aceengineer.com: the company pages, the blog, case studies, newsletters, engineering calculators, data-backed reports and a read-only MCP server. Vercel builds `main` and publishes `dist/`, so merging a pull request to `main` releases it.

## Change a page

1. Work in a branch. Edit the source in `content/` or `assets/`. Never edit `dist/`.
2. Build the site: `npm ci && npm run build`.
3. Preview it: `npm run serve`.
4. Run the tests: `npm test`.
5. Open a pull request. CI runs the [pull request checks](.github/workflows/ci.yml).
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
| Contact form | web3forms.com |

## Visual regression tests

Jest shows that the site builds and validates. It does not show that a page looks right. `npm run test:visual` compares screenshots of the built site with baselines in `tests/visual/__screenshots__/`, at 1280 × 900 and 375 × 812 pixels.

Pull requests compare the affected pages. Shared styles, navigation and build changes trigger all screenshots. Main and the nightly rebuild compare every screenshot and check link contrast across the whole site. The [CI notes](scripts/ci/README.md) explain selection and timings.

Baselines come from CI only. Fonts differ between a local machine and the CI container, so a local failure is a reason to look at the CI result, not evidence of a fault. The `visual` job does not block a merge (`continue-on-error: true`).

To update a baseline for an intended change:

1. Push the branch. The `visual` job uploads a `visual-regression-report` artifact with the differences and the new screenshots.
2. Check that every difference is intended.
3. Copy the new PNG files from the artifact over `tests/visual/__screenshots__/`. Commit them with the reason for the change.

Do not commit the result of `npm run test:visual:update`. It uses the local browser and does not match CI.
