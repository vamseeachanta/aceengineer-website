# AceEngineer website docs

Start with the [operator map](maps/aceengineer-website-operator-map.md): it lists the source files, tests and docs for each kind of change.

## Current documents

| Document | What it covers |
|---|---|
| [`../AGENTS.md`](../AGENTS.md) | Repo rules, routing table and the pull request check |
| [`../README.md`](../README.md) | How to change, build, preview and release a page |
| [Operator map](maps/aceengineer-website-operator-map.md) | Pages, content, calculators, scripts and tests |
| [Architecture](WEBSITE_ARCHITECTURE.md) | Site surfaces and change flow |
| [Deployment guide](DEPLOYMENT_GUIDE.md) | Vercel build, sloshing data publication and rollback |
| [Capabilities registry](capabilities-registry.md) | The data behind the capability pages |
| [Page metadata](seo-metadata.md) | Metadata rules, audit commands and a worked example |
| [Case-study summary](case-study-summary.md), [figures](case-study-figures.md), [consistency](case-study-consistency.md) | Case-study blocks, figure rules and the audit |
| [Data charts](data-charts.md) | Public data charts; example in `../content/data/_example/` |
| [MCP server install](mcp/INSTALL.md), [worked examples](mcp/EXAMPLES.md), [review record](mcp/REVIEW.md), [values from your own code edition](mcp/CODE_VALUES.md), [exposure stages](mcp/EXPOSURE.md), [local mode with nothing sent out](mcp/LOCAL.md), [free-trial call counter](mcp/TRIAL-COUNTER.md) | Client set-up, review of results and rollout of the public MCP server |
| [Agent-readable site](agent-readable-site.md) and its [baseline](agent-readable-status.md) | `llms.txt`, sitemap dates and the public reports list |
| [Sloshing corrections](sloshing-corrections-register.md) | Corrections made to the sloshing reports |
| [Repository structure](standards/repo-structure.md) | Allowed top-level paths and the checker |

The site runs on Vercel. `DNS_CONFIGURATION.md` describes the earlier GitHub Pages set-up and is out of date.

## Check after a docs change

```bash
uv run pytest tests/docs -k routing_surfaces
```

## Continual improvement

Keep access and rollout instructions aligned with the settings that the server supports.
