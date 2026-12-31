# Free-trial call counter

Issue #544. Status: code behind the flag `MCP_TRIAL_COUNTER`, off by default. Nothing ships live until the owner turns the flag on.

**Recommendation:** identify a trial caller by a per-user API key issued on sign-up, with the tier `trial`, and count calls per key id. The key system exists (`mcp-server/access.js`, `MCP_API_KEYS`). The count needs no personal data beyond the key id, and the sign-up that issues the key can be revoked by deleting one entry.

## Ways to identify a caller

| Identity | Privacy | Abuse risk | Effort |
|---|---|---|---|
| Per-user key issued on sign-up | The server holds a key id (`k_` and 6 hex digits), a tier and the SHA-256 hash of the key. The sign-up holds an e-mail address to send the key to; the counter holds only the key id and a count. | A user can sign up again for a new key. A rate on sign-ups per address, and a check that the e-mail address is new, limit that. A shared key is counted as one user. | Low. Keys, hashing, tiers and revocation are in `access.js`. Needs: a sign-up step that mints a `trial` key (`access.mintKey('trial')`) and adds its entry to `MCP_API_KEYS`. |
| OAuth client id | The client id names the MCP client application, not a person. Per-user OAuth needs an authorization server and user accounts, which hold more personal data than a key. | One client id is shared by every user of the same application, so a client-id count cuts off all of them at once. | High. Needs an authorization server, token checks on each call and account storage. |
| Anonymous install id | No personal data is sent. | The id is chosen by the client and can be reset at will, so the limit is advisory only. | Medium. Each client must send the id; MCP has no standard field for it. |

Caption: three ways to identify a caller, compared on privacy, abuse risk and effort.

## What the code does

- `mcp-server/trial-counter.js` counts `tools/call` requests for a known tool made with a key of the tier `trial`. Anonymous calls, keys of other tiers and other methods (`tools/list`, `ping`) are not counted.
- After 50 counted calls, `tools/call` returns a plain result, not an error: "The free trial of 50 calls is used. To continue using Deckhand, write to support@aceengineer.com." The notice names no price, and the notice itself is not counted.
- The store holds key ids and counts only. Request arguments, results, addresses and times are never stored with the count.
- `MemoryStore` keeps the counts in one process. `FileStore` keeps them in one text file (`MCP_TRIAL_STORE`, mode 600) for a long-running host process: each counted call appends one line holding only its key id, in one append-mode write, and a count is the number of lines that end in that key id. Several processes may share the file, for example the old and the new process during a restart. No writer rewrites the file, and there is no lock to wait for or take over, so no writer replaces another's count, even when a process is killed mid-call. A write cut short (a full disk) leaves a partial line that is not counted; that call fails with an error, and the next call's line still counts. Lines that do not end in a key id (`k_` and six hex digits) are dropped on read, a file that cannot be read is an error, and a key id that is not a string of that form is refused. The count an increment returns is read after its own line, so it may include a call another process made at the same moment.
- `allowance(who)` gives `{ counted, used, left, limit }`, or `{ counted: false, note: 'not counted yet' }` while the flag is off. The endpoint exposes it as `createEndpoint(...).trial`. `deckhand_status` (#543) does not read it yet: it still returns the fixed text `not counted yet`; wiring it to the allowance is open on #544.

Tests: `tests/js/mcp-trial-counter.test.js`.

## Not established

- A durable count on the live service. Vercel functions have no persistent disk, and each instance has its own memory, so the count on the Vercel front resets with the instance. A durable count needs the store on a worker host, with the key id sent from the front to the worker and counted there. That step is open on #544.
- The sign-up step that issues `trial` keys, and its limits on repeat sign-ups.
- Prices, payment and billing. They stay with the owner (harness rule 4).
