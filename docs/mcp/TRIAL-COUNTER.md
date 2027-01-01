# Free-trial call counter

The counter for #544 is off by default. Only `MCP_TRIAL_COUNTER=on` enables it. The original issue specifies a one-time trial of 50 calls. A later proposal on the issue replaces that trial with monthly credits. This implementation covers the one-time trial only.

Use a per-user API key issued on sign-up with the `trial` tier. Count calls by key ID. Removing the entry from `MCP_API_KEYS` revokes the key.

## Ways to identify a caller

| Identity | Privacy | Abuse risk | Effort |
|---|---|---|---|
| Per-user key issued on sign-up | The server holds a key ID (`k_` and 6 hex digits), a tier and the SHA-256 hash of the key. The sign-up holds an e-mail address to send the key to. The counter holds only the key ID and a count. | A user can sign up again for a new key. Rate limits and duplicate email checks reduce repeat sign-ups. A shared key is counted as one user. | Low. Keys, hashing, tiers and revocation are in `access.js`. A sign-up step must mint a `trial` key (`access.mintKey('trial')`) and add its entry to `MCP_API_KEYS`. |
| OAuth client ID | The client ID identifies the application. Per-user OAuth needs an authorization server and user accounts, which hold more personal data than a key. | One client ID is shared by every user of the same application, so a client-id count cuts off all of them at once. | High. Needs an authorization server, token checks on each call and account storage. |
| Anonymous install ID | A persistent ID can link requests from one installation. | The client can reset the ID at will, so the limit is advisory only. | Medium. Each client must send the ID. |

## What counts

- A known tool requested with a `trial` key spends one call once the request passes the rate checks. This includes calls whose arguments the tool refuses. Anonymous requests, other tiers, unknown tools and methods such as `tools/list` and `ping` spend no trial calls.
- Each workflow step counts toward the per-minute rate limit. An admitted workflow spends one trial call in total. A rate-limited workflow spends none.
- The endpoint handles a counted `deckhand_status` request locally. Its `result.allowance` includes that request. For example, after one calculation and one status call, the result is `{ "counted": true, "used": 2, "left": 48, "limit": 50 }`. Other callers and requests with the flag off still see `not counted yet`.
- After 50 counted calls, subsequent known tool requests receive a normal result with the message “The free trial of 50 calls is used. To continue using Deckhand, write to support@aceengineer.com.” The notice spends no trial calls.

## Storage

The store holds only key IDs and counts. It saves no arguments, results, addresses or timestamps. `MemoryStore` lasts for one endpoint instance. For a single long-running process, set `MCP_TRIAL_STORE` to a file path in a writable directory. `FileStore` writes a replacement JSON file with mode `0600` and renames it before updating the in-memory count. A failed write leaves the balance unchanged.

The tests are in `tests/js/mcp-trial-counter.test.js`.

## Continual improvement

- Reconcile the one-time trial and monthly credit proposals before enabling the counter.
- Provide a shared, durable counter across service instances. Each instance has its own memory, and the current worker protocol carries no key ID.
- Add key issuance and limits on repeat sign-ups.
