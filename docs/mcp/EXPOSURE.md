# Exposure stages for the AceEngineer MCP server

The server opens to outside users in three stages. Stage 1 (internal, now) needs only the install kit in `docs/mcp/INSTALL.md` and the Vercel firewall rule. Stage 2 (invited engineers, January 2027) needs edge rate limits, usage logging without personal data, an optional API key header for a paid tier and a status line on the /mcp page. Stage 3 (public listing, after stage 2 has run cleanly) needs terms, a plugin icon and a licence, then submissions to the Anthropic directory and the MCP Registry. Payment, prices and terms are owner decisions and are listed at the end.

| Stage | Who | Start | Gate to the next stage |
|---|---|---|---|
| 1. Internal | Owner's two Claude accounts and the team's clients | 20 Dec 2026 | `npm run mcp:smoke` passes every day for 7 days; every client in INSTALL.md checked once |
| 2. Invited | Named engineers who receive the install link | January 2027 | 30 days with no unplanned outage, no personal data in logs, rate limits tested, terms published |
| 3. Public | Anyone, through directories | After the stage 2 gate | None |

## Current state (19 Dec 2026)

- Fourteen read-only tools, no authentication, no outbound calls. Every tool declares `title`, `readOnlyHint: true` and `destructiveHint: false`.
- Rate limit: 300 POSTs per minute per IPv4 address or IPv6 /64, counted in memory on each function instance. Counters reset when an instance starts and are not shared between instances or regions, so the limit is per instance, not global.
- The edge rule recommended in `mcp-server/README.md` (Vercel WAF, 300 requests in 60 s per source IP on POST `/api/mcp`) is configured in the Vercel dashboard, not in this repository. Its status is not visible from here.
- Application log per tool call: tool name, duration and status. The input hash is returned to the caller and not logged. Vercel keeps its own request logs, which include the client IP.
- The /mcp page has no status line.
- `claude plugin validate --strict` passes for the marketplace and the plugin. The directory profile warns that the plugin has no icon and the repository has no licence file.

## Stage 1: internal (now)

Needs:

1. Install on every client with `docs/mcp/INSTALL.md`. One claude.ai connector per account covers Claude web, Desktop, mobile and Claude Code sessions logged in to that account.
2. Run `npm run mcp:smoke` against the live URL after each deploy that touches `mcp-server/` or `api/mcp.js`.
3. Confirm the Vercel WAF rate-limit rule exists (owner, Vercel dashboard).

No code change is needed for stage 1.

## Stage 2: invited engineers (January 2027)

### Rate limits per IP

- Enforce at the edge with the Vercel WAF rule: POST `/api/mcp` and `/api/mcp/`, keyed by source IP, 300 requests per 60 s, HTTP 429. Keep the per-instance counter in `server.js` as a second line.
- Add a key-based limit for the paid tier (below) in the function. A per-key quota that holds across instances needs a shared counter store (Vercel KV, Upstash Redis or similar). That is a new service with its own cost and needs owner approval. Until then, apply the paid-tier limit per instance and state that in the terms.
- Test: a scripted burst of 400 POSTs from one address returns HTTP 429 with `Retry-After` after request 300, from both the edge and the function.

### Optional API key header for a paid tier

- Header: `Authorization: Bearer <key>`. Every client in INSTALL.md can send it: claude.ai connector request headers (`authorization` is on the pre-approved header list), `claude mcp add --header`, Codex `bearer_token_env_var`, Gemini `headers`. A custom header name such as `X-AceEngineer-Key` would need Anthropic approval before claude.ai sends it, so do not use one.
- Behaviour: no header gives the free tier with today's limits. A valid key gives the paid tier with a higher limit. A header with an unknown or revoked key returns HTTP 401 with a JSON-RPC error and is not silently downgraded, so a mistyped key is visible.
- Storage: keep only SHA-256 hashes of keys, in an environment variable at first (a short list) and in the shared store once it exists. Compare in constant time. A key carries a short random ID prefix so logs can name the key without holding it.
- The tools stay identical in both tiers. The tier changes only limits and support.
- Tests: no header, valid key, unknown key, revoked key, header with the wrong scheme, and a 2026-07-28 request with the key.

### Usage logging without personal data

Log one JSON line per request with these fields only:

| Field | Example | Note |
|---|---|---|
| `event` | `mcp_tool_call`, `mcp_rate_limited`, `mcp_auth_failed` | |
| `tool` | `pipe_burst` | Absent for non-call methods |
| `method` | `tools/call` | |
| `protocol` | `2025-11-25` | |
| `client` | `claude-code` | `clientInfo.name` from `initialize`, cut to 40 characters, letters, digits, `-`, `_`, `.` only |
| `tier` | `free` or `paid` | |
| `key_id` | `k_7f3a2c` | The key's ID prefix, never the key or its hash |
| `status` | `ok`, `refused`, `error` | |
| `duration_ms` | `4` | |

Never log: IP address, user agent, tool arguments, results, input hash, request body, or any header value. Add a test that runs every golden case and asserts that no log line contains an argument value. Aggregate daily counts by tool, client, tier and status. The Vercel request logs still hold IPs. Set the shortest retention the plan allows and say so on the /mcp privacy section.

### Status line on the /mcp page

- A scheduled GitHub Actions job runs `npm run mcp:smoke` against the live URL every 6 hours.
- On a change of result (pass to fail or fail to pass) the job writes `assets/data/mcp-status.json` with `status`, `checked_utc`, `tools_passed` and `tools_total`, and opens or closes a GitHub issue. Writing only on change keeps commits rare.
- The build renders one line under "Server address": "Status: all 14 tools passed the reference check at 06:00 UTC, 12 Jan 2027." On failure: "Status: N of 14 tools failed the last reference check. Results may be unavailable." No uptime percentage until a month of data exists.

### Invitations

- Send invited engineers the link to INSTALL.md and a feedback address. Record who was invited and when, outside this repository.
- Publish the terms of use (owner step) before the first invitation.

## Stage 3: public listing

Needs, beyond stage 2:

1. Terms of use, privacy text and support address published at stable URLs.
2. Plugin icon: a square PNG, 512 to 2048 px, under 2 MB, at `plugins/aceengineer/.claude-plugin/icon.png`, with `"icon"` in `plugin.json`. The directory uses the first icon it sees and does not update it later.
3. A licence file at the repository root, and `termsOfServiceUrl`, `supportUrl` and `documentationUrl` in `plugin.json`.
4. `claude plugin validate --strict --profile directory ./plugins/aceengineer` passes.
5. Every tool exercised in the MCP Inspector and as a claude.ai custom connector.

Directories, in order of reach:

| Directory | What to submit | Requirements |
|---|---|---|
| Anthropic directory (connectors and plugins) | The remote server as a connector and `plugins/aceengineer` as a plugin, from <https://claude.ai/directory/manage> | Paid claude.ai plan; remote HTTPS server; tool titles and read-only hints; tested as a custom connector. [Submission guide](https://claude.com/docs/directory/publish) |
| MCP Registry (registry.modelcontextprotocol.io) | `server.json` with a `remotes` entry of type `streamable-http` and the live URL, published with `mcp-publisher` | Name `com.aceengineer/mcp` needs DNS or HTTP verification of aceengineer.com. [Remote servers](https://modelcontextprotocol.io/registry/remote-servers) |
| OpenAI (ChatGPT apps and connectors) | The remote server | Check the current submission route and requirements at the time of stage 3. |
| Gemini CLI extensions gallery | A `gemini-extension.json` in a public repository | Optional. |
| Community lists (Smithery, PulseMCP, Glama, mcp.so) | The URL and README | Optional. Several index the MCP Registry automatically. |

## Owner-only steps

These need the owner's accounts, money or signature. Nothing in this repository can do them.

| Step | Needed by | Decision or action |
|---|---|---|
| Vercel WAF rate-limit rule | Stage 1 | Create or confirm the rule; accept any plan cost |
| Shared counter store | Stage 2, if per-key quotas must hold across instances | Choose the service and accept its cost |
| Payment provider account | Stage 2 paid tier | Choose a provider. A merchant-of-record provider (for example Paddle or Lemon Squeezy) handles sales tax and VAT; Stripe leaves tax registration with AceEngineer. Open the account and complete identity and bank checks |
| Prices | Stage 2 paid tier | Free-tier limit, paid-tier limit, monthly price, annual price, trial or none |
| Key issue and revocation | Stage 2 paid tier | Who issues keys after payment (manual at first or a payment webhook) and the refund rule |
| Terms of use | Before the first invitation | Screening-only use, no warranty, limit of liability for engineering decisions, acceptable use, rate limits, data handling. Legal review recommended |
| Privacy text update | Stage 2 | State the logged fields, Vercel log retention and that billing data stays with the payment provider |
| Support address | Stage 3 | An address that will be answered |
| Directory submissions | Stage 3 | Submit from the owner's paid claude.ai account; add the DNS TXT record for the MCP Registry |
| Icon artwork and licence choice | Stage 3 | Approve the icon and choose the licence for the repository |
