# MCP server development loop

How a problem with the public MCP server, or a new tool, becomes a change that
clients use. Why the server is the Node server in this repository, with
digitalmodel as the engine of record, is in [ONE-ENGINE.md](ONE-ENGINE.md).

| Step | Where |
|---|---|
| 1. Open an issue | this repository for a tool, page or client set-up; digitalmodel when its function is wrong |
| 2. One tool per pull request | `mcp-server/tools/<slug>.js` and its own test files |
| 3. Golden and parity cases | digitalmodel or a hand calculation, never the tool |
| 4. Review | pull request review |
| 5. Release | merge to `main`; Vercel builds `main` |
| 6. Check the live server | `npm run mcp:smoke` |

## 1. Open an issue

Give the tool, the arguments (public or made-up values only), the expected
value, the value returned and the source of the expected value. Never put
client data into an issue. Engineering that could become a tool is labelled
`mcp-candidate` in this repository and in digitalmodel. Search for an open
issue on the same tool first and comment there.

## 2. One tool per pull request

A new tool touches only its own files; the list of files is in
[`mcp-server/README.md`, "Adding a tool"](../../mcp-server/README.md#adding-a-tool).
`tests/js/mcp-per-tool-files.test.js` fails when one is missing.

The tool calls no engineering of its own beyond the digitalmodel function it
names in `portedFrom`. It adds only argument checks, unit renames and
warnings. If the digitalmodel function is wrong, fix it in digitalmodel with
its own test, then regenerate the parity values here.

## 3. Golden and parity cases

- Golden cases (`tests/js/fixtures/mcp-golden/<tool>.json`) come from
  digitalmodel or an independent hand calculation, with the basis recorded in
  `review_basis`. Never generate them from the tool under test.
- Parity cases (`scripts/mcp-parity/cases/<tool>.json` and
  `adapters/<tool>.py`) compare the tool with digitalmodel main. The rules and
  the regenerate command are in
  [`scripts/mcp-parity/README.md`](../../scripts/mcp-parity/README.md).

## 4. Review

The reviewer checks:

- the formula and clause against the cited standard and edition;
- that the tool adds no calculation beyond the ported function;
- that golden cases are independent of the code;
- that refusal text names the field and rule;
- that the tool reads only public data.

## 5. Release

Run the fast check from [`AGENTS.md`](../../AGENTS.md) before the pull request.
A merge to `main` is a release: Vercel builds `main`.

## 6. Check the live server

After the deploy, run `npm run mcp:smoke` against the live URL. A new tool
appears in `tools/list` at once. Clients that keep a tool list from an
earlier session see it after a reconnect or restart; set-up for each client
is in [INSTALL.md](INSTALL.md).
