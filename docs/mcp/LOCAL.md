# Run Deckhand locally

Local mode runs the AceEngineer tools on your own computer, over standard input and output (MCP stdio transport). The process opens no network connection, starts no other process and keeps no log of inputs or results. It uses the same tool handler as the hosted server at `https://www.aceengineer.com/api/mcp` (`createHandler` in `mcp-server/server.js`); there is no second copy of any tool. Use it to try the tools before the server is announced, or to run them on confidential inputs.

Requirements: Node 18 or later and a clone of this repository. No `npm install` is needed; the server uses Node's standard library only.

```bash
git clone --depth 1 https://github.com/vamseeachanta/aceengineer-website
cd aceengineer-website
npm run mcp:local
```

`npm run mcp:local` runs `node mcp-server/local.js`, prints the start statement on stderr and then waits for JSON-RPC messages on stdin, one per line. Press Ctrl+D (Ctrl+Z then Enter on Windows) to stop it. The client settings below start `node` directly, not `npm`: npm writes a header line to stdout, which is the protocol channel.

In the settings, replace `/path/to/aceengineer-website` with the absolute path of your clone. On Windows, write the path with forward slashes, for example `C:/work/aceengineer-website/mcp-server/local.js`. The server name `aceengineer-local` keeps the local server apart from a hosted `aceengineer` entry; both can be configured at the same time.

## What the local process does and does not do

| Item | Local mode |
|---|---|
| Tools | The hosted tools, from the same handler. `tools/list` gives the current list |
| Network | None. No socket, HTTP request, DNS lookup or `fetch` |
| Other processes | None. The commit is read from the files in `.git`, not from `git` |
| Log | None. The hosted usage log is switched off; inputs and results are never written to stdout, stderr or disk |
| Files written | None, unless `--results-dir` is given |
| API keys and rate limit | Not used: the local process reads no keys and sets no request limit |
| Protocol | MCP stdio, newline-delimited JSON-RPC; `initialize` for 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05, and 2026-07-28 with the version in `params._meta` |

`tests/js/mcp-local.test.js` checks these rows. It starts the local server as a child process with every network, process and file-write function of Node replaced by one that reports the call, then runs every tool example and every reference case in `tests/js/fixtures/mcp-golden/` through a stdio MCP client. The test fails on any reported call or any new file in the working or home folder. A second run adds a tool that opens a socket, to show that the check detects it.

## Start statement

At start the server writes to stderr:

- the server name and version;
- the commit of the clone, read from `.git/HEAD`, or `unknown` when the folder is not a Git checkout (set `MCP_LOCAL_COMMIT` to the 40-character SHA for a copy without `.git`);
- `source`, the SHA-256 of every file in `mcp-server/`, code and bundled data, so that a local edit shows even when the commit is unchanged;
- the Node version and the protocol versions;
- whether the results folder is on;
- each tool with its version (server version and short commit), the digitalmodel or worldenergydata function it is ported from, and its edition basis.

Keep this statement with the results. To repeat a result, check out the commit, confirm that the `source` digest matches, and call the tool with the same arguments. The result digest is then the same.

## Results folder

`--results-dir <folder>` writes each successful tool result to that folder. It is off by default. The folder is created if it does not exist, and the server refuses to start when it cannot write there.

The folder doubles as a run register. Each successful call creates one private JSON file named for the report ID, for example `DH-PIPE-BURST-20261220-0001.json`. The sequence starts at 0001 for each tool and UTC date. The server reads the highest existing number, creates the next file exclusively and retries if another session took that number. Keep all entries together to avoid reusing a number. Different folders have independent sequences.

The last item in the reply names the one-page report. A client that agreed protocol 2025-06-18 or later at `initialize`, or sends 2026-07-28 in `params._meta`, gets a `resource_link`. Earlier versions (2025-03-26 and 2024-11-05) have no such content type, so they get a text item that gives the same `uri`. Send the `uri` to `resources/read` in the same session to generate the HTML from the recorded result. The first read saves it beside the JSON under the same report ID. Later reads return the saved HTML. The server checks both files for changes and never lists the contents of the folder. After restarting, open the HTML directly or [print a report from the saved JSON](REVIEW.md#print-a-calculation-report).

To get the calculation and report together, [request the attachment](REVIEW.md#request-the-report-with-the-calculation) in the tool call. This saves the HTML immediately. Without `--results-dir` the server can still attach a copy and writes no files.

Use a private folder outside the website. Keep the original JSON alongside any review and HTML copies. The result digest covers the calculation. It does not authenticate the register fields.

| Field | Holds |
|---|---|
| `format` | `aceengineer-mcp-local-result/1` |
| `tool` | Tool name |
| `report_id` | Deckhand prefix, tool name, UTC date and sequence |
| `run_id` | The original 12 hexadecimal digits of the result digest. Identical results share a run ID |
| `date` | UTC date of the run |
| `arguments` | The arguments as the client sent them |
| `digest` | SHA-256 of the result without its review block (`resultDigest` in `mcp-server/digest.js`); equal to `result.review.digest` |
| `commit`, `source_digest` | As in the start statement |
| `written_at` | UTC time of the call |
| `result` | The full result envelope: result values, warnings, method, references, edition basis, assumptions, validity range, inputs and the provisional review block |

A refused input writes no file. If the JSON cannot be written, the call returns a JSON-RPC error and no result, so that the folder holds every result the client received. If only the attachment fails, the reply keeps the calculation and explains that the report is unavailable. `scripts/mcp-review.js` and [REVIEW.md](REVIEW.md) describe how a person records a review decision against the digest.

## Claude Code

Command, run in a terminal (`--scope user` for every project; `--scope project` writes `.mcp.json` in the current repository; omit it for the current project only):

```bash
claude mcp add --transport stdio --scope user aceengineer-local -- node /path/to/aceengineer-website/mcp-server/local.js
```

Or `.mcp.json` in a project, here with the results folder on:

```json
{
  "mcpServers": {
    "aceengineer-local": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/aceengineer-website/mcp-server/local.js", "--results-dir", "/path/to/results"]
    }
  }
}
```

Check: `claude mcp list` shows `aceengineer-local` as connected. Source: [Claude Code MCP](https://code.claude.com/docs/en/mcp).

## OpenAI Codex CLI

Command:

```bash
codex mcp add aceengineer-local -- node /path/to/aceengineer-website/mcp-server/local.js
```

Or append to `~/.codex/config.toml`:

```toml
[mcp_servers.aceengineer-local]
command = "node"
args = ["/path/to/aceengineer-website/mcp-server/local.js", "--results-dir", "/path/to/results"]
```

Check: `codex mcp list` lists `aceengineer-local`. Source: [Codex: Model Context Protocol](https://developers.openai.com/codex/mcp).

## Gemini CLI

Command (`--scope user` writes `~/.gemini/settings.json`; the default, project scope, writes `.gemini/settings.json`):

```bash
gemini mcp add --scope user aceengineer-local node /path/to/aceengineer-website/mcp-server/local.js
```

Or merge into `~/.gemini/settings.json`. Give the results folder here rather than on the `gemini mcp add` line, where Gemini CLI would read `--results-dir` as its own option:

```json
{
  "mcpServers": {
    "aceengineer-local": {
      "command": "node",
      "args": ["/path/to/aceengineer-website/mcp-server/local.js", "--results-dir", "/path/to/results"]
    }
  }
}
```

MCP servers are switched off in a folder Gemini does not trust. Leave `trust` at its default, `false`, so Gemini asks before each tool call. Check: `gemini mcp list` shows `aceengineer-local` as CONNECTED. Source: [Gemini CLI: MCP servers](https://geminicli.com/docs/tools/mcp-server/).

## Test of this page

`tests/js/mcp-local.test.js` reads the three sections above, takes the command and arguments from every snippet, replaces the placeholder paths and starts each one with an MCP stdio client (`initialize`, `tools/list`, one `tools/call`). A snippet that names the wrong file, argument or key fails the test.
