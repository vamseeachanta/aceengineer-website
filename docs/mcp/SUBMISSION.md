# Deckhand directory submissions

The packages pass local checks. On 27 December 2026, MCP Inspector returned the
expected answers for all eight reviewer cases and one valid case per live tool.
The new titles and annotations still need deployment. Nothing has been submitted.

**ready** means a file or check is complete. **owner** means an account, consent,
private information or publication is needed. Follow [OWNER-STEPS.md](OWNER-STEPS.md)
in order. [Stage 2](EXPOSURE.md) is AceEngineer’s release rule. It requires 30 days
without an unplanned outage, log and rate-limit checks and published terms before
public listing. Neither vendor’s review replaces that rule.

## Prepare the folders

From the repository root, use Node 20 or later and a new output folder. The
packer checks the tracked manifests and copies only the selected files to
`anthropic/`, `openai/` and `google/`. The ZIP command runs inside the OpenAI root
so that both the portable files and hidden compatibility files reach the reviewer.

```sh
node scripts/mcp-pack.js --sync
node scripts/mcp-pack.js "$TMPDIR/deckhand-packages"
cd "$TMPDIR/deckhand-packages"
claude plugin validate --strict --profile directory ./anthropic
agy plugin validate --strict ./google
(cd openai && zip -q -r ../openai.zip .)
unzip -t openai.zip
```

Use an approved build for upload. The job scratch folder is temporary.
Run `claude plugin validate --strict .claude-plugin/marketplace.json` from the
repository root too. For a release, update the version in `package.json`, the
lockfile and `SERVER_INFO.version` in `mcp-server/server.js` together. The server
runs from a standalone copy of `mcp-server/`. Keep the package description
aligned with `server.json`, which supplies the display name and URLs.
The packer imports the reviewer tables and the first
release paragraph here. Run `--sync` after editing them. See [INSTALL.md](INSTALL.md)
for local client setup. Each bundle carries the [MIT licence](https://opensource.org/license/mit)
described in the [service terms](https://www.aceengineer.com/mcp/terms/).

## Anthropic

Use the same organization and endpoint for both [submission routes](https://claude.com/docs/directory/publish).
Start with the remote connector. The plugin submission reads a GitHub folder.
The local marketplace is a separate installation route.

| Requirement | State | Evidence or action |
|---|---|---|
| Plan, role and directory terms | owner | Use a paid Claude organization with submission rights. On Team use an Owner, on Enterprise an Owner or Directory role. Confirm the review contact privately. |
| Single remote URL and authentication | ready | [Connector form](connector.json) and `plugins/aceengineer/.mcp.json` use `https://www.aceengineer.com/api/mcp`. No sign-in, OAuth or headers. |
| Name, one-liner, description and categories | ready | [Listing fields](connector.json) fit the [form](https://claude.com/docs/connectors/building/submission) limits of 100, 200 and 2,000 characters and one to five categories. Use Productivity if offered. |
| Slug and artwork approval | owner | Check availability of `aceengineer` before approval. The published slug is permanent. The owner approved the shared icon on 29 December 2026 and the copyright line on 28 December 2026. |
| Company, use cases and data handling | ready | AceEngineer operates its own service. It screens public engineering inputs and searches bundled data. No account, writes, transfers, sponsored content, health records, media generation, external query interface or file access. |
| Public documentation, privacy, support and terms | ready | [Setup](https://www.aceengineer.com/mcp/#add), [privacy](https://www.aceengineer.com/mcp/#privacy), [support](https://www.aceengineer.com/mcp/#support) and [terms](https://www.aceengineer.com/mcp/terms/) resolve. The owner must verify mail delivery and retention below. |
| Icon and screenshots | ready | `plugins/aceengineer/.claude-plugin/icon.png` is a square 512 px PNG of 24,858 bytes, drawn from [deckhand-logo.svg](brand/deckhand-logo.svg). Use [deckhand-logo-small.svg](brand/deckhand-logo-small.svg) at 64 px or less. The connector guide asks for an icon without stating a size range. This server has no interactive UI, carousel or external link action. |
| Tool design and discovery | ready | The [connector checklist](https://claude.com/docs/connectors/building/review-criteria) requires a title and the applicable hint for every tool. Both protocols return unique short titles, names of at most 64 characters, specific descriptions and read-only annotations. See [measurements](#discovery-size). |
| Inspector and valid inputs | ready | [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector) exercised every live tool. [Results](#reviewer-cases) include invalid inputs and the server’s corrections. |
| Custom connector and Test & launch | owner | The form allows either test route at attestation. The checklist requests both. In Claude use each tool with its [example](EXAMPLES.md), including any additions since the Inspector run. |
| Plugin files and licence | ready | `plugins/aceengineer/` contains the manifest, README with over 40 prose words, LICENSE and HTTP configuration. The public repository and the assembled folder pass local validation. |
| Marketplace source and version | ready | The [marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference) permits `git-subdir`. The entry selects `plugins/aceengineer` on `main` and leaves the plugin version to its manifest. Strict validation passed. |
| Portal scan, compliance and publication | owner | Follow [bundle checks](https://claude.com/docs/plugins/pre-submission-checklist) and [plugin submission](https://claude.com/docs/plugins/submit). Verify GitHub push access, name availability and data handling. Resolve blocking findings. Review seven connector and four plugin acknowledgements separately. Publish each approved entry explicitly. |

## OpenAI

ChatGPT and Codex share a listing. The [Apps SDK link](https://developers.openai.com/apps-sdk/deploy/submission)
redirects to [plugin submission](https://developers.openai.com/plugins/deploy/submission).
Use the [package guide](https://developers.openai.com/plugins/build/plugins) and
[plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines).

| Requirement | State | Evidence or action |
|---|---|---|
| Publisher and submission rights | owner | Choose the owning organization and project in [Plugins](https://platform.openai.com/plugins). Verify the publisher. Use an organization owner or Apps Management Write. |
| Portable package and identity | ready | Root `plugin.json` declares Agent Plugins 1.0.0, ID `aceengineer`, semantic version, author and description. The checked ZIP contains the package contents with no wrapper folder. |
| Fixed HTTPS endpoint and anonymous transport | ready | Root `mcp.json` uses `streamable-http`. The sole server declares `extensions["com.openai"].auth.type` as `none`. No headers or reviewer credentials. |
| Codex compatibility | ready | `.codex-plugin/plugin.json` references the packed `.mcp.json` with the same endpoint and explicit authentication setting. |
| Listing and prompts | ready | `extensions.com.openai.interface` has name and subtitle within 30 characters each, description within 4,000, developer within 80, Productivity category, Read capability and three distinct prompts within 128 characters each without mentions. The verified identity controls the displayed publisher. |
| Four public HTTPS URLs | ready | Website, support, privacy and terms use the same publisher and resolve. The links are in both manifests. |
| Privacy content and support delivery | owner | The [live notice](https://www.aceengineer.com/mcp/#privacy) states the data, purposes, retention, recipients and user controls. Log retention follows the hosting plan: [one hour on Hobby, one day on Pro](https://vercel.com/docs/logs/runtime). Update the notice when the plan changes. Verify support delivery before review. |
| Icons | ready | `./assets/icon.png` supplies the primary logo and composer icon. The square PNG meets the 48–4,096 px and 5 MiB raster limits. Dark variants are optional. Shared artwork approval applies here too. |
| Tool independence and annotations | ready | Each operation has its own schema. `readOnlyHint` is true, `destructiveHint` and `openWorldHint` are false for computations and bounded lookups. No generic executor. |
| Domain ownership | owner | Serve the exact dashboard challenge as plain text at the displayed HTTPS host under `/.well-known/openai-apps-challenge`. Keep it out of source control and the package. |
| Five positive and three negative cases, release notes | ready | The ZIP supplies `review.test_cases` and `publication.release_notes` under `extensions.com.openai`. Imported cases are read-only. Fix them here and repackage if needed. |
| Client tests and video | owner | Run the [prompts](#reviewer-cases) in the connected client and record the [walkthrough](#one-minute-video-script). Enter an accessible URL in Review details. |
| Upload, scans and publication | owner | Inspect Metadata & Skills and MCPs, resolve findings, confirm policy attestations and submit for review. Publish the approved version separately. |

The generic [1.0.0 MCP schema](https://agent-plugins.org/schemas/1.0.0/mcp.schema.json)
disallows extra server keys. OpenAI requires its authentication extension on the
server in every upload. The ZIP follows OpenAI’s example. Confirm acceptance in
the dashboard and keep the explicit anonymous setting.

## Google

Keep this optional distribution separate. Google’s [transition notice](https://github.com/google-gemini/gemini-cli#readme)
directs individual Google AI plan users to Antigravity CLI.

| Requirement | State | Evidence or action |
|---|---|---|
| Gemini CLI manifest | ready | `google/gemini-extension.json` supplies the name, version, description and `httpUrl` at the package root. |
| Public repository and gallery | owner | If approved, publish just the contents of `google/` at repository root and add the topic `gemini-cli-extension`. The [gallery](https://geminicli.com/docs/extensions/releasing/) checks public repositories daily. |
| Optional GitHub release | owner | A Git branch can distribute the extension. If using Releases, match `v1.0.0` to the manifest version. |
| Antigravity transport | ready | `google/mcp_config.json` uses `serverUrl`. [MCP settings](https://antigravity.google/docs/mcp/) and [INSTALL.md](INSTALL.md) cover manual setup. |
| Native plugin, README, prompts and logo | ready | `google/.antigravity-plugin/plugin.json` and the bundled icon passed `agy plugin validate --strict` in the assembled package. |
| Client accounts, artwork and optional partner intake | owner | Confirm the shared icon and check both clients. The [Antigravity guide](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace) describes its separate partner submission. |

## Discovery size

Measured locally on 27 December 2026 against main `798ea2fe` with the same 97 tools.
Run `node tests/mcp-acceptance/discovery.js` to count the compact JSON-RPC reply
with ID 1 and the 489 instruction characters. The combined limit remains 123,400.

| Protocol | Main list | New list without tool titles | New list | New total with instructions |
|---|---:|---:|---:|---:|
| 2025-11-25 | 121,824 | 119,645 | 122,295 | 122,784 |
| 2026-07-28 | 122,149 | 119,970 | 122,620 | 123,109 |

Removing only top-level tool titles isolates their cost of 2,650 characters
and 2,650 UTF-8 bytes. Explicit false destructive hints add 2,328 characters.
Shorter labels and shared fields save 4,507, leaving a net increase of 471
characters per reply. Repeated fields use local [JSON Schema anchors](https://json-schema.org/understanding-json-schema/structuring).
The [MCP schema dialect](https://modelcontextprotocol.io/specification/2025-11-25/basic)
supports these references. Discovery tests expand them and compare units,
bounds, required fields, defaults and method warnings with the baselines.

## Reviewer cases

On 27 December 2026 (Chicago time), MCP Inspector CLI 2.21.0 called
`https://www.aceengineer.com/api/mcp` anonymously. The first valid
[reference case](../../tests/js/fixtures/mcp-golden/) for each live tool passed
(97/97). The eight separate calls below also passed (8/8). The checks used
`scripts/mcp-live-check.js` for values, warnings, references and exact refusal
text. The tables record the live answers. Refusals quote the diagnostic clause.
Live discovery still lacked tool titles and explicit destructive hints at the
time of the run. Recheck discovery after deployment before any attestation.

Use a fresh client conversation for each prompt. Show method, limits, warnings
and “Screening result. Verify with a qualified engineer before use.” on success.

### Five positive cases

| Case | Prompt | Expected tool | Live answer |
|---|---|---|---|
| P1 Lift | Find the tension per leg for two identical legs carrying a centered 100 kN load at 30 degrees from vertical. | `sling_tension` | `tension_per_leg_kn` = 57.735026918962575 kN. Each leg carries 50 kN vertically. |
| P2 Expansion | Find the free growth of a 1000 m pipe heated by 50 °C with an expansion coefficient of 0.000012 per °C. | `thermal_growth` | `free_growth_mm` = 600 mm, or 0.6 m. |
| P3 Current | Find drag per metre on a 0.5 m diameter cylinder in a 2 m/s current. Use a drag coefficient of 1.05 and default water properties. | `current_drag` | `drag_n_per_m` = 1076.25 N/m. |
| P4 Berthing | Screen a 700 kJ fender for a vessel displacing 50000 t at 0.15 m/s approach speed. Use default coefficients. | `berthing_energy` | `berthing_energy_kj` = 590.625 kJ. Utilisation is 0.84375. The fender passes the screen. The warning says the mass, eccentricity and softness coefficients used defaults (1.5, 0.7 and 1). Supply case-specific values when known. |
| P5 Weather | Check a 12 h operation with a 1.5 m significant wave height limit. Use successive 3 h blocks with heights [1, 1, 2.5, 1, 1.5, 1, 1, 3] m. | `weather_window` | `workability_pct` = 50%. Calm runs last 6 h and 12 h, starting at hours 0 and 9. Only the second qualifies. Calm hours account for 75%. The operation fits. |

### Three negative cases

Ask for corrected inputs. Do not report a calculated value or silently change
a number. The last column gives the recorded refusal if the client passes the
invalid arguments to the tool. A clarification before a call also passes.

| Case | Prompt | Expected response | Live refusal |
|---|---|---|---|
| N1 Horizontal legs | Find the tension in two identical legs carrying a centered 80 kN load at 90 degrees from vertical. | Horizontal legs cannot carry the vertical load. Ask for the angle from vertical below 90 degrees. | `sling_tension` refuses `angle_from_vertical_deg: must be less than 90 degrees, received 90 degrees`. |
| N2 Negative length | Find the free growth of a −1 m pipe heated by 50 °C with an expansion coefficient of 0.000012 per °C. | A negative length is invalid. Ask for a nonnegative length. | `thermal_growth` refuses `length_m: must be at least 0 m, received -1 m`. |
| N3 Conflicting inputs | Calculate drag on a 1 m diameter cylinder in a 1 m/s current using both a drag coefficient of 1 and a roughness ratio of 0.001. | The two inputs specify alternative ways to obtain the coefficient. Ask which to use. | `current_drag` refuses `give exactly one of drag_coefficient and roughness_ratio`. |

## Release notes for 1.0.0

Deckhand 1.0.0 connects ChatGPT and Codex to AceEngineer’s read-only engineering
screens without sign-in. This release adds short tool titles and explicit
read-only, destructive and open-world hints. Calculation methods are unchanged.

## One-minute video script

Use a clean test account and the prompts above. Record real responses. Cut
waiting time and show each tool name, input and result as it is discussed.

- **00–06** Show the installed plugin and tools. “Deckhand runs read-only engineering checks. I connected the HTTPS server without signing in.”
- **06–15** Open P1 and its method. “Two equal legs, each thirty degrees from vertical, carry a hundred kilonewtons. Each leg takes 57.735 kilonewtons in tension.”
- **15–25** Show P2 and P3. “The heated pipe grows 600 millimetres. With the supplied coefficient, current drag is 1076.25 newtons per metre.”
- **25–35** Show P4 and expand its warning. “The berthing energy is 590.625 kilojoules, below the fender rating of 700. The tool flags the default coefficients.”
- **35–43** Show P5. “Three quarters of the record is calm. One twelve-hour window qualifies, so workability is fifty percent.”
- **43–55** Show N1, N2 and N3 in sequence. “Horizontal legs, a negative length and conflicting drag inputs each need clarification. None returns a calculated value.”
- **55–60** Hold on the result notice. “Screening result. Verify with a qualified engineer before use.”

## Continual improvement

Recheck the vendor forms and repeat the live cases for each release. Keep the
date, tool count and discovery measurements together so comparisons use the same catalogue.
