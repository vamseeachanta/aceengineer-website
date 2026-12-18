# MCP server development loop

How a problem with the public MCP server becomes a fix that clients use. The
engine and its design are described in [ONE-ENGINE.md](ONE-ENGINE.md).

| Step | Where | Who |
|---|---|---|
| 1. Log the finding | desk job report, section "MCP findings" | any desk job |
| 2. Open an issue labelled `mcp` | digitalmodel, or this repo for page and client set-up | the desk |
| 3. Fix or add one tool a day | branch in digitalmodel, one PR | daily tool job |
| 4. Review | PR review | Codex |
| 5. Merge | merge on green (ecosystem rule 3) | machine manager |
| 6. Deploy | `mcp-public.yml` on push to main, to Cloud Run | GitHub Actions |
| 7. Clients pick up the change | see section 7 | clients |

## 1. Log the finding

Every desk job that uses the server ends its report with a section titled
**MCP findings**. Write "none" if there are none. Each finding is one line:

`tool | arguments (public values only) | expected | got | source of the expected value`

A finding is a wrong number, a missing guard, a refusal that should not
happen, unclear wording, or a missing tool. Never paste client or family
data into a finding (ecosystem rule 5). Rebuild the case with public or
made-up values first.

## 2. Open an issue labelled mcp

The desk turns each finding into one issue:

```bash
gh issue create --repo vamseeachanta/digitalmodel --label mcp \
  --title "mcp: <tool>: <one-line problem>" --body "<the finding line, plus a reproducing tools/call body>"
```

- Engine problems go to digitalmodel: numbers, guards, tool wording, new
  tools.
- The `content/mcp/` page and client set-up go to this repository.
- Check for an open `mcp` issue on the same tool first, and comment there
  rather than opening a duplicate.

## 3. One tool a day

A scheduled job takes the next item and opens one PR in digitalmodel. The
oldest open `mcp` bug comes first. Otherwise it takes the next unported tool:
`sn_fatigue_life`, `mooring_catenary`, `scatter_workability`, `decline_and_eur`,
`weather_window`, `cathodic_protection_anode_design`, then
`bsee_production_lookup`.

The PR contains:

- `src/digitalmodel/mcp_public/tools/<tool>.py`: calls the digitalmodel
  function and adds only argument checks, unit renames and warnings.
- `src/digitalmodel/mcp_public/specs/<tool>.json`: schema, title,
  description, method, references, assumptions and validity range.
- The registration line in `tools/__init__.py`.
- Golden cases in `tests/mcp_public/fixtures/mcp-golden.json`. Generate the
  expected numbers from digitalmodel or an independent hand calculation, and
  record the basis in `review_basis`. Never generate them from the tool under
  test.
- For a ported tool: a clean run of
  `python scripts/mcp_public/drift/drift.py tests/mcp_public/fixtures/mcp-golden.json <tool>`,
  or a stated reason for each difference over 0.1 %.

If the digitalmodel function itself is wrong, fix the function in the same PR
with its own test. Never correct it in the tool layer.

## 4. Review by Codex

Codex reviews each PR (ecosystem rule 8). It checks:

- the formula and clause against the cited standard;
- that the tool adds no calculation beyond glue;
- that golden cases are independent of the code;
- that refusal text names the field and rule, never the value;
- that no data beyond the public files listed in ONE-ENGINE.md section 3 is
  read.

## 5. Merge on green

The PR merges when every check on its head passes (ecosystem rule 3). The
check that covers the server is `Public MCP server / MCP golden and protocol
tests`.

## 6. Deploy on merge

A push to digitalmodel main runs `.github/workflows/mcp-public.yml`. The
workflow:

1. tests;
2. builds `config/deploy/mcp-public/Dockerfile`;
3. pushes the image to Artifact Registry;
4. deploys a new Cloud Run revision tagged with the commit;
5. lists the tools on the new revision.

The deploy job is skipped until the repository variables `GCP_PROJECT_ID`,
`GCP_REGION`, `GCP_WIF_PROVIDER` and `GCP_DEPLOY_SA` are set.

Every result reports the commit in `code.commit`. A bad revision is rolled
back in Cloud Run by sending traffic to the previous revision.

Until all ten tools are ported, `https://www.aceengineer.com/api/mcp` is still
the Node server in this repository (`api/mcp.js`). Port new tools only in
digitalmodel. Change the Node tools only to fix bugs.

## 7. How clients pick up new tools

The public URL stays `https://www.aceengineer.com/api/mcp`. A new tool appears
in `tools/list` after deploy. Each client refreshes its list differently:

| Client | Set-up | New tools appear | Source |
|---|---|---|---|
| Claude Code | `claude mcp add --transport http aceengineer https://www.aceengineer.com/api/mcp` (or the `aceengineer` plugin in this repo) | at the next session start. The server sends no list-changed notice (stateless), so a running session keeps its list until restart or `/mcp` reconnect | https://code.claude.com/docs/en/mcp |
| claude.ai custom connector | Settings > Connectors > Add custom connector, URL above, no sign-in. Team and Enterprise: an Owner adds it for the organisation | refresh is not documented. Remove and re-add the connector if a new tool does not appear | https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp |
| ChatGPT | Plugins > + > Add custom MCP server, URL above, no authentication. Documented for Business and Enterprise/Edu | manual: use Refresh in the app settings. Enterprise admins publish the update | https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt and https://developers.openai.com/api/docs/guides/developer-mode |
| Codex CLI | `codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp`, or `[mcp_servers.aceengineer]` with `url` in `config.toml` | refresh is not documented. Restart Codex | https://developers.openai.com/codex/mcp |
| Anthropic Messages API (our scripts) | `mcp_servers: [{type: "url", url, name: "aceengineer"}]` and `tools: [{type: "mcp_toolset", mcp_server_name: "aceengineer"}]`, header `anthropic-beta: mcp-client-2025-11-20` | each request without a recorded or pinned tool list fetches the list again. With `mcp-client-2026-09-15`, a replayed `mcp_tool_listing` block keeps the old list | https://platform.claude.com/docs/en/agents-and-tools/mcp-connector |
| OpenAI Responses API (our scripts) | `tools: [{type: "mcp", server_label: "aceengineer", server_url, require_approval: "never"}]` | a new conversation fetches the list. While an `mcp_list_tools` item stays in context, it is not fetched again. `allowed_tools` must name a new tool before it can be used | https://developers.openai.com/api/docs/guides/tools-connectors-mcp |

All sources were read on 2026-12-16. Our own scripts should not pin tool lists,
so a deploy reaches them on the next run.

## Data rule

The server uses public methods and the public datasets listed in ONE-ENGINE.md
section 3 only. Client data and family data never go to this server, its image,
its storage or its findings (ecosystem rule 5).
