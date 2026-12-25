# Connect to Deckhand

Deckhand is an MCP server for engineering screening. The commands use `aceengineer` as the connection name. Keep that name if you already have a connection.

Server URL: `https://www.aceengineer.com/api/mcp`. Transport: Streamable HTTP, stateless, JSON replies. No sign-in, API key or header. All tools are read-only; `tools/list` and the [/mcp page](https://www.aceengineer.com/mcp/) give the current list.

Use public or non-confidential inputs. Review the [terms of use](https://www.aceengineer.com/mcp/terms/) and contact [support@aceengineer.com](mailto:support@aceengineer.com) for help.

| Client | Fastest route | Section |
|---|---|---|
| claude.ai (web, Desktop, mobile) and Claude Code signed in to that account | Add a custom connector once per account | [1](#1-claudeai-custom-connector) |
| Claude Code without a claude.ai login, or per project | `/plugin install` or `claude mcp add` | [2](#2-claude-code) |
| Claude Desktop | The same claude.ai connector | [3](#3-claude-desktop) |
| OpenAI Codex CLI | `codex mcp add` or `~/.codex/config.toml` | [4](#4-openai-codex-cli) |
| Antigravity CLI | `agy mcp add` or the Google package | [Antigravity](#antigravity-cli) |
| Gemini CLI (Code Assist) | `gemini mcp add`, `~/.gemini/settings.json` or the extension | [5](#5-gemini-cli) |
| ChatGPT on the web (Business, Enterprise, Edu) | Add a custom MCP server under Plugins | [6](#6-chatgpt) |
| Local package tests | Assemble the three folders | [Packages](#local-package-tests) |
| Any other MCP client | Remote Streamable HTTP URL | [7](#7-generic-mcp-client) |
| Claude Code, Codex or Gemini CLI with nothing sent out | Local process over stdio from a clone | [LOCAL.md](LOCAL.md) |

The terminal commands below that end in `mcp list` show the server connection. They show no tool count. Use `tools/list` in section 7 for the full list.

After setup, start a new chat and check that the assistant calls the sling tool for this request.

> Use Deckhand to find the tension in each leg of two identical slings carrying a centered 100 kN load at 30 degrees from vertical.

Each leg carries half the load vertically, so the expected tension is 50 kN divided by cos 30°, or 57.735 kN per leg. [EXAMPLES.md](EXAMPLES.md) has a worked prompt and result for every tool. To check the server itself, run `npm run mcp:smoke` from a clone of this repository, with Node 18 or later ([8](#8-check-the-server)).

These instructions follow the vendor guides and command help checked on 19 Dec 2026. The directory listings are pending. Choose one connection route per client.

## Local package tests

Run `node scripts/mcp-pack.js ../deckhand-packages` from the repository root with Node 20 or later. Use a new output path. The command creates three independent folders. Preserve the dotfiles when copying them. See [SUBMISSION.md](SUBMISSION.md) for the release checks.

- **Claude Code**. Run `claude --plugin-dir ../deckhand-packages/anthropic` to test the local bundle. The marketplace in section 2 points to `main` and will only fetch these changes after release.
- **ChatGPT desktop and Codex**. Copy the `openai` folder to `plugins/aceengineer` in a test project. In the project root, merge the entry below into `.agents/plugins/marketplace.json`. Restart the client, select the local marketplace in Plugins and install Deckhand. The current package uses `plugin.json` and `mcp.json` at its root. Older Codex reads `.codex-plugin/plugin.json` and `.mcp.json`.
- **Google**. The `google` folder contains both the Gemini extension and the Antigravity plugin. Follow the instructions for your client below.

Use this [local marketplace format](https://developers.openai.com/plugins/build/plugins) for the OpenAI package.

```json
{
  "name": "local-engineering",
  "interface": { "displayName": "Local engineering" },
  "plugins": [{
    "name": "aceengineer",
    "source": { "source": "local", "path": "./plugins/aceengineer" },
    "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
    "category": "Productivity"
  }]
}
```

## 1. claude.ai custom connector

One connector per Claude account covers Claude on the web, Claude Desktop, the mobile apps and any Claude Code session logged in to that account. Repeat these steps in each account.

Free, Pro, Max or Ultra plan:

1. Open <https://claude.ai/customize/connectors>.
2. Select **Add**, then **Add custom connector**. Choose **Web** if prompted.
3. Enter `https://www.aceengineer.com/api/mcp` as the remote MCP server URL. Use `Deckhand` for the name. Select **Continue** if shown.
4. Choose **No sign-in**. Leave OAuth client and request headers empty. Leave **Advanced > Transport** unchanged.
5. Click **Add**. In a chat, open **+**, find Deckhand under **Connectors** or **Plugins** and turn it on.

On Team or Enterprise plans, an Owner adds the connector once at **Organization settings > Connectors** (<https://claude.ai/admin-settings/connectors>), with **Add custom connector**, type **Web**, the same URL and **No sign-in**. Members then open <https://claude.ai/customize/connectors/yours> and click **Connect** on the entry labelled custom. An Enterprise member with permission to manage organization libraries can also add it. Free plans allow one custom connector. Submission to the [public directory](https://claude.com/docs/directory/publish) requires a paid plan.

Claude Code: run `/mcp` in a session. The server appears in the claude.ai section. Connectors load only when Claude Code is logged in with a claude.ai subscription. They do not load when `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `apiKeyHelper`, a cloud provider or a `claude setup-token` token supplies the credential. In those cases use section 2.

From a terminal, Claude Code v2.1.330 or later can create the same account connector: `claude mcp add --web aceengineer https://www.aceengineer.com/api/mcp`. Complete the step it opens in claude.ai. The `--web` flag needs a claude.ai sign-in on a paid plan (`claude mcp add --help`, v2.1.353); on a Free plan add the connector in the browser as above.

If Deckhand already appears in `/mcp`, skip section 2 to avoid duplicate tools.

Sources: [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted), [Claude Code MCP: Use MCP servers from claude.ai](https://code.claude.com/docs/en/mcp#use-mcp-servers-from-claude-ai).

## 2. Claude Code

After release, run both commands inside a Claude Code session.

```text
/plugin marketplace add https://raw.githubusercontent.com/vamseeachanta/aceengineer-website/main/.claude-plugin/marketplace.json
/plugin install aceengineer@aceengineer
```

The [direct marketplace URL](https://code.claude.com/docs/en/plugins/marketplace-reference#marketplace-sources) fetches only the catalog file. The `git-subdir` entry then fetches `plugins/aceengineer` from `main`. The `owner/repo` shorthand can download the whole website when registering the marketplace.

The plugin contributes `plugins/aceengineer/.mcp.json`.

```json
{
  "mcpServers": {
    "aceengineer": {
      "type": "http",
      "url": "https://www.aceengineer.com/api/mcp"
    }
  }
}
```

Alternative without the plugin. Run in a terminal. `--scope user` makes the server available in every project. `--scope project` writes it to `.mcp.json` in the current repository for the whole team. Omit the flag for the current project only.

```bash
claude mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp
```

Check: `claude mcp list` in a terminal, or `/mcp` in a session, shows `aceengineer` as connected. A JSON entry with `url` and no `type` is a configuration error. `streamable-http` is accepted as an alias for `http`.

Sources: [Claude Code MCP](https://code.claude.com/docs/en/mcp), [Create a marketplace](https://code.claude.com/docs/en/plugin-marketplaces), [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference).

## 3. Claude Desktop

Use the claude.ai connector from section 1. Claude Desktop shows connectors from the account it is signed in to, so no local configuration is needed.

Do not put this URL in `claude_desktop_config.json`. That file starts local stdio servers on your computer. Remote servers are added as custom connectors, and Claude connects to them from Anthropic's infrastructure.

Source: [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/remote-mcp).

## 4. OpenAI Codex CLI

For the shared ChatGPT and Codex bundle, see [Local package tests](#local-package-tests). To connect directly, run this command.

```bash
codex mcp add aceengineer --url https://www.aceengineer.com/api/mcp
```

Or append to `~/.codex/config.toml` (create the file if it does not exist). The same lines are in `plugins/aceengineer/codex-config.toml`.

```toml
[mcp_servers.aceengineer]
url = "https://www.aceengineer.com/api/mcp"
```

Do not set `bearer_token_env_var`, `http_headers` or `command` for this server. Codex rejects an entry that mixes `command` with `url`. Optional keys: `enabled = false` to switch the server off, `tool_timeout_sec` to change the per-call timeout.

Check: `codex mcp list` in a terminal, or `/mcp` in the Codex TUI, lists `aceengineer`.

See [Codex MCP configuration](https://developers.openai.com/codex/mcp) and [OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins).

## Antigravity CLI

On 18 June 2026, Google moved individual free access and Google AI Pro and Ultra users from Gemini CLI to Antigravity CLI. [Google’s transition notice](https://github.com/google-gemini/gemini-cli#readme) lists the Code Assist users who can still use Gemini CLI.

The direct command adds or updates the user configuration. Put flags before the server name. `agy mcp add --help` also confirms that the CLI detects HTTPS URLs automatically. No header is required.

```bash
agy mcp add --type http aceengineer https://www.aceengineer.com/api/mcp
agy mcp list
```

Alternatively, merge this entry from `plugins/aceengineer/mcp_config.json` into `~/.gemini/config/mcp_config.json` for all projects or `.agents/mcp_config.json` in one trusted workspace.

```json
{
  "mcpServers": {
    "aceengineer": {
      "serverUrl": "https://www.aceengineer.com/api/mcp"
    }
  }
}
```

Antigravity reads `serverUrl` or `url` for Streamable HTTP. It rejects Gemini’s `httpUrl` and the old SSE transport. Open `/mcp` to confirm the server is connected and inspect the tools.

To test the packaged plugin instead, use the [assembled folder](#local-package-tests). Antigravity reads `.antigravity-plugin/plugin.json` and the root `mcp_config.json`. Check the plugin section in `/mcp`.

```bash
agy plugin install ../deckhand-packages/google
agy plugin list
```

See Google’s [MCP setup](https://antigravity.google/docs/mcp/), [migration guide](https://antigravity.google/docs/cli/gcli-migration/) and [plugin guide](https://antigravity.google/docs/build-plugins/).

## 5. Gemini CLI

Command (`--scope user` writes `~/.gemini/settings.json`; the default, project scope, writes `.gemini/settings.json`). Gemini CLI 0.74.1 writes the entry as `"url"` with `"type": "http"`, which is Streamable HTTP and works with this server:

```bash
gemini mcp add --scope user --transport http aceengineer https://www.aceengineer.com/api/mcp
```

Or merge this entry into `~/.gemini/settings.json`. The `httpUrl` key also works with older Gemini CLI releases. Version 0.74.1 deprecates it in favour of `url` with `type` set to `http`.

```json
{
  "mcpServers": {
    "aceengineer": {
      "httpUrl": "https://www.aceengineer.com/api/mcp"
    }
  }
}
```

To test the extension, use the [assembled Google folder](#local-package-tests) from a terminal. Review the folder before accepting the trust prompt.

```bash
gemini extensions install ../deckhand-packages/google
```

If you already have a checkout, `gemini extensions install ./plugins/aceengineer` also works from its root. The website repository URL will not work as an extension source. Gemini looks for `gemini-extension.json` at the repository root. A separate public repository, the `gemini-cli-extension` topic and a versioned release are pending. An entry in `settings.json` takes precedence over the extension.

Do not set `"type": "sse"`: this server does not serve the older SSE transport. Releases before the `type` key read a bare `url` as SSE, so on an older Gemini CLI use `httpUrl`. Gemini CLI 0.74.1 reads a bare `url` as Streamable HTTP. MCP servers are switched off in a folder Gemini does not trust; `gemini mcp list` then shows the server as Disabled. Leave `trust` at its default, `false`, so Gemini asks before each tool call.

Check: `gemini mcp list` in a terminal, or `/mcp` in a session, shows `aceengineer` as CONNECTED.

See the [extension reference](https://github.com/google-gemini/gemini-cli/blob/main/docs/extensions/reference.md), [release guide](https://geminicli.com/docs/extensions/releasing/) and [Gemini MCP settings](https://geminicli.com/docs/tools/mcp-server/).

## 6. ChatGPT

For the desktop package use [Local package tests](#local-package-tests). On the web, Business admins and owners can add a custom server. Enterprise and Edu admins can also authorize selected members to create connections. Developer mode is not needed.

1. Open <https://chatgpt.com/plugins>, select the plus button and then **Add custom MCP server**.
2. Name the connection `Deckhand`. Under **Connection**, enter `https://www.aceengineer.com/api/mcp`. The server needs no authentication.
3. Read the risk notice, confirm it and select **Create as a plugin**. The discovered tools should match the [/mcp page](https://www.aceengineer.com/mcp/) list.
4. Install the plugin, start a new conversation, type `@` and select Deckhand.

Source: [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

## 7. Generic MCP client

| Setting | Value |
|---|---|
| Transport | Streamable HTTP (not SSE) |
| URL | `https://www.aceengineer.com/api/mcp` |
| Authentication | None required. Leave credentials and custom headers empty. |
| Protocol versions | 2026-07-28 (`server/discover`, version in `params._meta`); 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05 through `initialize` |
| Request | One JSON-RPC message per POST, `Content-Type: application/json`, body up to 64 KiB |
| Reply | One `application/json` body. No sessions, no `Mcp-Session-Id`, no event stream |
| Limit | Free tier: 300 POSTs per minute per IPv4 address or IPv6 /64 on each function instance. With a key: 3,000 per minute per key on each instance. Above the limit: HTTP 429, a JSON-RPC error and `Retry-After` in seconds |

Raw check from a terminal:

```bash
curl -s https://www.aceengineer.com/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2025-11-25' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

A GET in a browser returns HTTP 405 with a short JSON description. That is expected.

Sources: [MCP specification 2025-11-25, Streamable HTTP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#streamable-http), read from its source file [`transports.mdx`](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2025-11-25/basic/transports.mdx); server details in `mcp-server/README.md`.

## 8. Check the server

The check needs Node 18 or later and a clone of this repository, because it compares the replies with the reference cases in it. It has no dependencies, so `npm install` is not needed. An MCP client needs neither.

```bash
git clone --depth 1 https://github.com/vamseeachanta/aceengineer-website
cd aceengineer-website
npm run mcp:smoke                                  # live endpoint
npm run mcp:smoke -- http://127.0.0.1:3000/api/mcp # any other endpoint
```

The script sends `initialize`, `server/discover` and `tools/list`, then calls each tool once with the first result case for that tool in `tests/js/fixtures/mcp-golden/<tool>.json`. Results must match the fixture within 10⁻⁹ relative. It prints one PASS or FAIL line per check and per tool and exits 0 when all pass, 1 on any failure and 2 when the endpoint cannot be reached. Behind an HTTPS proxy, run it with `NODE_USE_ENV_PROXY=1` (Node 22.21 or later).

For every reference case rather than one per tool, run `node scripts/mcp-live-check.js`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Tools appear twice in Claude Code | Both the claude.ai connector and the plugin or `claude mcp add` entry are active. Remove one. |
| Connector missing in Claude Code | Claude Code is not logged in with a claude.ai subscription, or `disableClaudeAiConnectors` is set. Use section 2. |
| Antigravity does not show the server | Verify the `mcp_config.json` location and `serverUrl`. Restart the server from `/mcp`. |
| Gemini shows DISCONNECTED | On an older Gemini CLI, an entry with `url` and no `type` is read as SSE. Change it to `httpUrl`. Also check that the entry does not set `"type": "sse"`. |
| Gemini shows Disabled | The current folder is not trusted. Run `gemini` in it once and trust the folder, or add it with `/permissions`. |
| HTTP 429 | More than 300 requests in a minute from one address. Wait 60 seconds. |
| HTTP 405 in a browser | Expected. MCP clients use POST. |
