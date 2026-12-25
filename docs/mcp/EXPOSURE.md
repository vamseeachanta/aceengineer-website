# Exposure stages for Deckhand

The server opens to outside users in three stages. Stage 1 (internal, now) needs only the install kit in `docs/mcp/INSTALL.md` and the Vercel firewall rule. Stage 2 (invited engineers, January 2027) needs edge rate limits, usage logging without personal data, an optional API key header for a paid tier and a status line on the /mcp page. Stage 3 (public listing, after stage 2 has run cleanly) needs terms, a plugin icon and a licence, then submissions to the Anthropic directory and the MCP Registry. Payment, prices and terms are owner decisions and are listed at the end.

| Stage | Who | Start | Gate to the next stage |
|---|---|---|---|
| 1. Internal | Owner's two Claude accounts and the team's clients | 20 Dec 2026 | `npm run mcp:smoke` passes every day for 7 days; every client in INSTALL.md checked once |
| 2. Invited | Named engineers who receive the install link | January 2027 | 30 days with no unplanned outage, no personal data in logs, rate limits tested, terms published |
| 3. Public | Anyone, through directories | After the stage 2 gate | None |

## Current state (19 Dec 2026)

- Read-only tools only (the count is the length of `tools/list`), no authentication. Every listed tool declares `readOnlyHint: true` and `openWorldHint: false`. Calculations run in the function, or on the self-hosted worker when forwarding is configured (`MCP_BACKEND=self`). The worker and, when the optional allowance is on, the counter store are the only network calls.
- Rate limit: 300 anonymous POSTs per minute per IPv4 address or IPv6 /64, and 3,000 per minute per API key, counted in memory on each function instance. Counters reset when an instance starts and are not shared between instances or regions, so the limits are per instance, not global. See "Stage 2 access: built" below.
- The edge rule recommended in `mcp-server/README.md` (Vercel WAF, 300 requests in 60 s per source IP on POST `/api/mcp`) is configured in the Vercel dashboard, not in this repository. Its status is not visible from here.
- Optional API keys in `Authorization: Bearer <key>`, switched on by the `MCP_API_KEYS` environment variable. Until the owner sets it, every request is anonymous, as before.
- Application log per tool call: tool name, tier, duration, success and status, plus a keyed daily hash of the client network. The input hash is returned to the caller and not logged. Vercel keeps its own request logs, which include the client IP.
- The /mcp page has no status line.
- `claude plugin validate --strict` passes for the marketplace and the plugin. The directory profile warns that the plugin has no icon and the repository has no licence file.

## Stage 2 access: built (19 Dec 2026)

The function side of stage 2 access is in `mcp-server/access.js` and `mcp-server/server.js`. Nothing changes for current clients until the owner sets the environment variables below, except that a 429 reply now carries a JSON-RPC error body and a `Retry-After` of the seconds left in the minute (up to 60) instead of a plain JSON message and a fixed 60.

What is built:

- **Per-IP limit for anonymous calls.** 300 POSTs per minute per IPv4 address or IPv6 /64 on each function instance, set by `MCP_RATE_LIMIT_ANON`. Above it: HTTP 429, `Retry-After`, and a JSON-RPC error with code -32029 and `data` giving the tier, limit and seconds to wait.
- **Optional API key.** `Authorization: Bearer <key>`. Keys look like `ace_7f3a2c_<43 random characters>`, where `7f3a2c` is the key ID. The server holds only `MCP_API_KEYS`, a comma-separated list of `<key_id>:<tier>:<sha256 of the key>`, and compares hashes in constant time. A valid key gets 3,000 POSTs per minute per key on each instance (`MCP_RATE_LIMIT_KEY`), counted per key and not per address, and the reply carries `"_meta": {"com.aceengineer/tier": "<tier>"}`. An unknown or removed key, or a header with another scheme, gets HTTP 401 with JSON-RPC error -32001 and is not downgraded to the free tier. Refused keys spend the address's anonymous allowance. With `MCP_API_KEYS` unset or blank, keys are off and the header is ignored. Anonymous reply bodies have no tier field and are unchanged.
- **Usage log.** One JSON line per tool call through `console.log`, which Vercel keeps in its function logs: `{"event":"mcp_tool_call","tool":"pipe_burst","tier":"free","ok":true,"status":"ok","duration_ms":1,"ip_hash":"3f9c0a17b2de"}`. Keyed calls add `key_id` (`k_7f3a2c`). `ip_hash` is 12 hex characters of HMAC-SHA256 over the UTC date and the address (IPv4) or /64 (IPv6), keyed with `MCP_LOG_SALT`. It counts distinct clients in a day without holding the address, cannot be reversed without the salt, and changes every day. Refusals log `mcp_rate_limited` and `mcp_auth_failed` lines with the same fields. No inputs, results, input hash, headers or addresses are logged; a test runs every golden case and checks this.
- **Key script.** `node scripts/mcp-keys.mjs mint --tier paid` prints a new key, its ID and the `MCP_API_KEYS` entry. `node scripts/mcp-keys.mjs hash --tier paid < key.txt` rebuilds the entry for an existing key.
- **Smoke test with a key.** `MCP_API_KEY=<key> npm run mcp:smoke` sends the key and prints the tier on the `initialize` line.
- **Tests.** `tests/js/mcp-access.test.js`: anonymous limit, burst of 400, configured limits, no header, valid key in both protocol eras, key limit, unknown key, revoked key, wrong scheme, keys switched off, malformed key list, CORS, log fields and the no-inputs-in-logs check, and the key script.

The per-minute limits stay local to each instance. The `client`, `method` and `protocol` log fields, daily aggregation and the status line on the /mcp page remain open. The server sees `clientInfo` only on `initialize`. If the server moves to Cloud Run (pull request #282), carry over the same environment variables and access rules.

### Optional call and reply token allowances

The allowance is off by default. With it off, the handler behaves as before: replies keep the same bytes and headers, and local calculations still return synchronously. The owner controls these environment variables.

- `MCP_QUOTA_ENABLED` must equal `1` to check the allowance.
- `MCP_QUOTA_REDIS_URL` and `MCP_QUOTA_REDIS_TOKEN` select the HTTPS Redis REST endpoint and its bearer token. All instances need the same store and the same `MCP_LOG_SALT` so anonymous counts agree.
- `MCP_QUOTA_LIMITS` is a JSON object. Each entry in `monthly` uses a tier from `MCP_API_KEYS` as its key. The `daily` entry sets a small allowance for each anonymous network hash. Both require positive whole numbers for `calls` and `tokens`. Missing or invalid limits leave that group without an allowance check.
- The optional `extraCalls` object maps a UTC month to key IDs and extra calls. An increase applies to that key for that month only. It preserves both counts and the token limit.

Replace the placeholders with the configured identifiers, UTC month and whole numbers.

```text
{
  "monthly": { "<tier>": { "calls": <count>, "tokens": <count> } },
  "daily": { "calls": <count>, "tokens": <count> },
  "extraCalls": { "<YYYY-MM>": { "<key_id>": <count> } }
}
```

The request start time selects the UTC calendar month for a key or the UTC day for a network hash. Only successful `tools/call` replies count. After building the reply, the server divides the character count of its text by four and rounds up. It counts that text once, excludes the structured copy and cannot see tokens used by the caller's AI program.

Forwarded calls are admitted and counted the same way as calls calculated in the function. Once either limit is reached, the next call returns an ordinary tool error with the allowance and the UTC renewal date. The final reply can use more tokens than remain. Calls that arrive while earlier calls are still running can all pass both checks, across all instances. Every success is counted, so a burst can exceed the call limit by the number of calls in flight, and the token limit by the reply tokens of those calls. The HTTP headers `MCP-Calls-Remaining` and `MCP-Tokens-Remaining` show the balance, with a minimum of zero. The server omits the balance from the result.

Redis receives one `GET` before calculation and one `EVAL` after success. The script reads the latest totals and writes them together with expiry at renewal. Each request has a 500 ms timeout. If the store fails, the server returns the calculation, omits the balance headers and logs `mcp_quota_unavailable` with the failed operation. It skips retries because a timed-out write may have succeeded. The `EVAL` script uses the Lua `cjson` library. Before switching the allowance on, run one `EVAL` against the chosen store; if it fails, every call is logged as `mcp_quota_unavailable` with operation `add` and nothing is counted.

#### Draft privacy text for the allowance

When allowances are on, the shared store holds only the key ID or daily network hash, the UTC month or day, the successful call count and the estimated reply token count. The record expires at renewal. We send no API key, network address, inputs or results to the counter store.

### Owner steps in Vercel

Project settings, Environment Variables, Production. Mark each as Sensitive. A change takes effect on the next deployment.

1. `MCP_LOG_SALT`: a random secret of at least 16 characters, for example the output of `openssl rand -hex 32`. Set it before the first invitation so the log hash is stable across instances for the day. Without it each instance uses its own random salt.
2. `MCP_API_KEYS`: for each paid user, run `node scripts/mcp-keys.mjs mint --tier paid` on your own machine, send the key to the user by a private channel, and add the printed entry to the list, separated by commas. Record the key ID against the user outside this repository. To revoke a key, delete its entry and redeploy.
3. `MCP_RATE_LIMIT_ANON` and `MCP_RATE_LIMIT_KEY`: leave unset for 300 and 3,000 per minute, or set whole numbers once prices and tier limits are decided.
4. Vercel WAF: the edge rule of 300 requests per 60 s per IP would also cap keyed users. Limit the rule to requests without an `Authorization` header, or add a second, higher rule for requests that have one.
5. After the deployment, run `npm run mcp:smoke` and `MCP_API_KEY=<a test key> npm run mcp:smoke`. The second should show `tier paid` on the initialize line. Then revoke the test key.

## Stage 1: internal (now)

Needs:

1. Install on every client with `docs/mcp/INSTALL.md`. One claude.ai connector per account covers Claude web, Desktop, mobile and Claude Code sessions logged in to that account.
2. Run `npm run mcp:smoke` against the live URL after each deploy that touches `mcp-server/` or `api/mcp.js`.
3. Confirm the Vercel WAF rate-limit rule exists (owner, Vercel dashboard).

No code change is needed for stage 1.

## Stage 2: invited engineers (January 2027)

### Rate limits per IP

- Enforce at the edge with the Vercel WAF rule: POST `/api/mcp` and `/api/mcp/`, keyed by source IP, 300 requests per 60 s, HTTP 429. Keep the per-instance counter in `server.js` as a second line.
- The owner must approve a shared store before enabling the optional allowances. The per-minute limits apply independently.
- Test: a scripted burst of 400 POSTs from one address returns HTTP 429 with `Retry-After` after request 300, from both the edge and the function.

### Optional API key header for a paid tier

- Header: `Authorization: Bearer <key>`. Every client in INSTALL.md can send it: claude.ai connector request headers (`authorization` is on the pre-approved header list), `claude mcp add --header`, Codex `bearer_token_env_var`, Gemini `headers`. A custom header name such as `X-AceEngineer-Key` would need Anthropic approval before claude.ai sends it, so do not use one.
- Behaviour: no header gives the free tier with today's limits. A valid key gives the paid tier with a higher limit. A header with an unknown or revoked key returns HTTP 401 with a JSON-RPC error and is not silently downgraded, so a mistyped key is visible.
- Keep key hashes in `MCP_API_KEYS`. Compare them in constant time. The shared counter store uses only the short key ID to identify a key.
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

- Built: `.github/workflows/mcp-live-smoke.yml` runs `npm run mcp:smoke` against the live URL every 6 hours and on manual dispatch. A failed run is tried once more after 3 minutes.
- Each run writes `mcp-status.json` with `status`, `checked_utc`, `tools_passed` and `tools_total` (`scripts/mcp-live-status.js`) and keeps it for 90 days as the workflow artifact `mcp-status`. It commits nothing.
- When the check starts to fail, the workflow opens one GitHub issue. When it passes again, the workflow closes that issue. The run is red while the server fails.
- Not built: the status line itself. It changes the /mcp page and needs its own owner-approved issue, which also decides how the page reads the status.
- Proposed: one line under "Server address": "Status: all N tools passed the reference check at 06:00 UTC, 12 Jan 2027." On failure: "Status: M of N tools failed the last reference check. Results may be unavailable." No uptime percentage until a month of data exists.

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
| MCP Registry (registry.modelcontextprotocol.io) | The root [server.json](../../server.json) describes the hosted Streamable HTTP endpoint. Keep its version in sync with `package.json`. | The name `io.github.vamseeachanta/deckhand` uses GitHub authentication as `vamseeachanta`. See [remote server ownership](https://modelcontextprotocol.io/registry/remote-servers). |
| OpenAI (ChatGPT apps and connectors) | The remote server | Check the current submission route and requirements at the time of stage 3. |
| Gemini CLI extensions gallery | A `gemini-extension.json` at the root of a public repository and the topic `gemini-cli-extension` | Optional. The manifest is `plugins/aceengineer/gemini-extension.json`; a listing needs it at a repository root. |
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
| Terms of use | Before listing | Verify the [MIT licence and screening notice](https://www.aceengineer.com/mcp/terms/) after deployment |
| Privacy text update | Stage 2 | State the logged fields, Vercel log retention and that billing data stays with the payment provider |
| Support address | Stage 3 | Confirm delivery to `support@aceengineer.com` |
| Directory submissions | Stage 3 | Submit to the Anthropic directory and use GitHub authentication with `mcp-publisher` for the MCP Registry |
| Icon artwork | Stage 3 | Approve the icon |
