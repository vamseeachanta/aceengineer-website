# Deckhand submission kit

The three packages are ready for local tests. Public listing waits for the
[stage 2 checks](EXPOSURE.md), owner approval and client tests. No listing,
challenge token, release tag or separate repository has been published.

**ready** means the file or local check is complete. **draft** means
artwork needs approval. **owner** marks an external action or decision. **open** marks a gap the code has not closed.
Paths start at the repository root.

## Prepare the folders

Run from the website repository with Node 20 or later. Choose a new output
directory. The script checks the tracked files and copies only the listed
package files, including hidden files. It makes no network requests.

```sh
node scripts/mcp-pack.js ../deckhand-packages
```

Edit `version` and `description` in `package.json` once per release. Keep the
lockfile version in step. `server.json` supplies the display name (`title`),
the endpoint and the site URLs. The description must match the `server.json` description.
Edit listing details in `scripts/mcp-pack.js`. Run `node scripts/mcp-pack.js --sync`
to refresh the registry entry, manifests, connector form and icon copies.
Review the diff and run `npm test -- --selectProjects mcp-server` before packing.
The server reports the same package version. The schema URLs have their own versions.

The output contains `anthropic/`, `openai/` and `google/`. Use each folder as a
package root. Each holds `LICENSE`, the MIT licence that the
[terms page](https://www.aceengineer.com/mcp/terms/) publishes for the code. The [installation guide](INSTALL.md)
covers local tests. Recheck every public link from outside the organization.

## Anthropic

Submit the remote server as an MCP connector first. Submit the Claude Code bundle
separately under the same organization and pair the listings. Both use
`https://www.aceengineer.com/api/mcp`.

| Requirement | State | File and action |
|---|---|---|
| Paid Claude account and directory terms | owner | `docs/mcp/EXPOSURE.md`. Use the [developer portal](https://claude.ai/directory/manage) and supply the review contact privately. |
| Fixed HTTPS endpoint, no sign-in, read only | ready | `plugins/aceengineer/.mcp.json` and `docs/mcp/connector.json`. Select a single URL and no authentication. |
| Name up to 100 characters, one-liner up to 200, description up to 2,000, one to five categories | ready | `docs/mcp/connector.json`. Copy these fields into the form. Confirm Productivity in the category list. |
| Permanent URL slug | owner | `docs/mcp/connector.json` proposes `aceengineer`. Check availability and approve the spelling before publication. |
| Company, use cases and data handling | ready | `plugins/aceengineer/.claude-plugin/plugin.json` and `content/mcp/index.html`. AceEngineer runs its own calculations and bundled lookups. No account, writes, sponsored content or health records. |
| Public documentation and privacy URL | ready | `plugins/aceengineer/.claude-plugin/plugin.json` points to [the setup steps](https://www.aceengineer.com/mcp/#add) and [privacy notice](https://www.aceengineer.com/mcp/#privacy). |
| Support contact and terms | ready | The [terms page](https://www.aceengineer.com/mcp/terms/) and the [support section](https://www.aceengineer.com/mcp/#support) give the terms and support@aceengineer.com. `docs/mcp/EXPOSURE.md` asks the owner to confirm delivery to that address. |
| Square PNG, 512 to 2048 px, under 2 MB | draft | `plugins/aceengineer/.claude-plugin/icon.png` is a 512 px export of `assets/favicon.svg`. Approve it before the first upload. |
| Title, readOnlyHint and correct answers for valid inputs on every tool | open | `tools/list` sends `readOnlyHint` true and `openWorldHint` false on every tool, and `tests/js/mcp-server.test.js` checks the recorded results. Tool titles were removed from `tools/list` in #421 to keep discovery short. Decide whether to restore them before submission. |
| Test every tool through MCP Inspector and a Claude custom connector | owner | `docs/mcp/EXAMPLES.md` and `tests/js/fixtures/mcp-golden/`. Record client results before attesting in the portal. |
| Bundle manifest, README of at least 40 words and HTTP transport | ready | `plugins/aceengineer/.claude-plugin/plugin.json`, `plugins/aceengineer/README.md` and `plugins/aceengineer/.mcp.json`. |
| Licence | ready | `plugins/aceengineer/LICENSE` is the [MIT](https://opensource.org/license/mit) text that the terms page applies to the code, with the line `Copyright (c) 2026 AceEngineer`. Confirm the copyright line. |
| Marketplace subdirectory, repository and ref | ready | `.claude-plugin/marketplace.json` uses `git-subdir` with `plugins/aceengineer` on `main`. |
| Bundle validation and submission | owner | Run `claude plugin validate --strict --profile directory` on the assembled `anthropic/` folder. Review the portal findings for both submissions. |

See Anthropic’s [submission routes](https://claude.com/docs/directory/publish),
[connector form](https://claude.com/docs/connectors/building/submission),
[connector checks](https://claude.com/docs/connectors/building/review-criteria),
[bundle checks](https://claude.com/docs/plugins/pre-submission-checklist) and
[marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference).

## OpenAI

ChatGPT and Codex share one package. For review, zip the **contents** of
`openai/`, including dotfiles. Keep `plugin.json` and `mcp.json` at the ZIP root.

| Requirement | State | File and action |
|---|---|---|
| Verified developer and permission to submit | owner | Use the [Plugins dashboard](https://platform.openai.com/plugins) with the verified publisher and owning project. Keep account details outside the repository. |
| Portable identity, version, author and description | ready | `plugins/aceengineer/plugin.json` declares the Agent Plugins schema. |
| Streamable HTTP and anonymous access | ready | `plugins/aceengineer/mcp.json` declares `streamable-http` and `extensions["com.openai"].auth.type` set to `none` on the server entry. No reviewer credentials. |
| Older Codex | ready | `plugins/aceengineer/.codex-plugin/plugin.json` uses `openai/.mcp.json` generated by `scripts/mcp-pack.js`. |
| Display name and short description up to 30 characters each, long description up to 4,000, developer name, category and capabilities | ready | `plugins/aceengineer/plugin.json` under `extensions["com.openai"].interface`. The Codex manifest repeats the same interface. |
| Up to three distinct starter prompts, 128 characters each | ready | `plugins/aceengineer/plugin.json` under `defaultPrompt`. |
| Website and privacy links | ready | `plugins/aceengineer/plugin.json` sets `websiteURL` and `privacyPolicyURL`. Confirm the hosting log retention with the provider before review. |
| Support and terms links | ready | `plugins/aceengineer/plugin.json` sets `supportURL` to <https://www.aceengineer.com/mcp/#support> and `termsOfServiceURL` to the published <https://www.aceengineer.com/mcp/terms/>. |
| Square composer icon and logo, at least 48 px | draft | `plugins/aceengineer/assets/icon.png` serves both `composerIcon` and `logo`. Approve the shared artwork. |
| Tool annotations | ready | `mcp-server/server.js` sets `readOnlyHint` true and `openWorldHint` false. Calculations and bundled data stay on the server. |
| Domain challenge | owner | Use the HTTPS host shown in the portal. Serve only its exact plain-text token at `/.well-known/openai-apps-challenge`. No token file is staged. |
| Five positive and three negative cases, release notes | ready | `docs/mcp/SUBMISSION.md` below. Enter these in Review details after running the cases in the client. |
| Video walkthrough and accessible URL | owner | Record the script in `docs/mcp/SUBMISSION.md` below. Check that a reviewer can open the recording. |
| Upload, scan, connect, test and submit | owner | Use the approved `openai/` ZIP. Check every discovered tool and the eight prompts before submitting. |

**Schema check.** OpenAI’s [submission examples](https://developers.openai.com/plugins/deploy/submission)
use Agent Plugins 1.0.0 and require the authentication extension. The generic
[1.0.0 MCP schema](https://agent-plugins.org/schemas/1.0.0/mcp.schema.json)
rejects extra server fields, including `extensions`. This package follows the
OpenAI example. Check the ZIP in the dashboard before submitting. Keep the
explicit `none` setting.

See OpenAI’s [packaging guide](https://developers.openai.com/plugins/build/plugins)
and [review fields and submission steps](https://developers.openai.com/apps-sdk/deploy/submission).

## Google

Keep both Google clients in the small `google/` folder. For the future public
repository, copy that folder’s **contents** to the repository root, including
the hidden manifest. To host a small Claude marketplace there too, copy the
website’s `.claude-plugin/marketplace.json` to that same relative path. Its
`git-subdir` entry already points back to the plugin in the website repository.
This keeps the marketplace checkout small. No website files are needed.

| Requirement | State | File and action |
|---|---|---|
| Gemini extension name, version, description and HTTP URL at repository root | ready | `plugins/aceengineer/gemini-extension.json` becomes `google/gemini-extension.json`. It uses `httpUrl`. |
| Public GitHub repository | owner | Publish only the approved `google/` contents in a new repository after the stage 2 checks. |
| Gallery discovery | owner | Add the GitHub topic `gemini-cli-extension` to the new repository. Check the indexed entry after publication. |
| Versioned release | owner | Tag the approved commit `v1.0.0` for this version, matching `gemini-extension.json`. |
| Antigravity CLI remote transport and manual setup | ready | `plugins/aceengineer/mcp_config.json` uses `serverUrl`. `docs/mcp/INSTALL.md` gives the command, global file and workspace file. |
| Native Antigravity manifest, prompts, logo and README | ready | `plugins/aceengineer/.antigravity-plugin/plugin.json`, `plugins/aceengineer/assets/icon.png` and `plugins/aceengineer/README.md`. |
| Artwork approval | owner | Confirm `plugins/aceengineer/assets/icon.png`. Rebuild before release. |
| Client checks and optional Antigravity Marketplace | owner | Test `google/` in both clients. Check `agy plugin validate --strict` on that folder. The [partner intake](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace) is separate from Gemini gallery discovery. |

See Google’s [Gemini release guide](https://geminicli.com/docs/extensions/releasing/),
[CLI transition notice](https://github.com/google-gemini/gemini-cli#readme),
[Antigravity MCP settings](https://antigravity.google/docs/mcp/) and
[plugin guide](https://antigravity.google/docs/build-plugins/).

## Reviewer cases

Use a fresh chat for each prompt. All figures come from the matching files in
[the recorded results](../../tests/js/fixtures/mcp-golden/). Compare the named
result fields before display rounding. For each successful call show the method,
limits, warnings and the notice “Screening result. Verify with a qualified
engineer before use.”

### Five positive cases

| Case | Prompt | Expected tool | Recorded result |
|---|---|---|---|
| P1 Lift | Find the tension per leg for two identical legs carrying a centered 100 kN load at 30 degrees from vertical. | `sling_tension` | `tension_per_leg_kn` = 57.735026918962575 kN. Each leg carries 50 kN vertically. |
| P2 Expansion | Find the free growth of a 1000 m pipe heated by 50 °C with an expansion coefficient of 0.000012 per °C. | `thermal_growth` | `free_growth_mm` = 600 mm, or 0.6 m. |
| P3 Current | Find drag per metre on a 0.5 m diameter cylinder in a 2 m/s current. Use a drag coefficient of 1.05 and default water properties. | `current_drag` | `drag_n_per_m` = 1076.25 N/m. |
| P4 Berthing | Screen a 700 kJ fender for a vessel displacing 50000 t at 0.15 m/s approach speed. Use default coefficients. | `berthing_energy` | `berthing_energy_kj` = 590.625 kJ. Utilisation is 0.84375. The fender passes the screen. Report the default coefficient warning. |
| P5 Weather | Check a 12 h operation with a 1.5 m significant wave height limit. Use successive 3 h blocks with heights [1, 1, 2.5, 1, 1.5, 1, 1, 3] m. | `weather_window` | `workability_pct` = 50%. One window lasts 12 h. Calm hours account for 75%. The operation fits. |

### Three negative cases

Ask for corrected inputs. Do not report a calculated value or silently change
a number. The last column gives the recorded refusal if the client passes the
invalid arguments to the tool. A clarification before a call also passes.

| Case | Prompt | Expected response | Recorded check |
|---|---|---|---|
| N1 Horizontal legs | Find the tension in two identical legs carrying a centered 80 kN load at 90 degrees from vertical. | Horizontal legs cannot carry the vertical load. Ask for the angle from vertical below 90 degrees. | `sling_tension` refuses `angle_from_vertical_deg: must be less than 90 degrees, received 90 degrees`. |
| N2 Negative length | Find the free growth of a −1 m pipe heated by 50 °C with an expansion coefficient of 0.000012 per °C. | Ask for a nonnegative length. | `thermal_growth` refuses `length_m: must be at least 0 m, received -1 m`. |
| N3 Conflicting inputs | Calculate drag on a 1 m diameter cylinder in a 1 m/s current using both a drag coefficient of 1 and a roughness ratio of 0.001. | The two inputs specify alternative ways to obtain the coefficient. Ask which to use. | `current_drag` refuses `give exactly one of drag_coefficient and roughness_ratio`. |

## Release notes for 1.0.0

This release packages Deckhand, the read-only AceEngineer server, for Claude Code, ChatGPT,
Codex, Gemini CLI and Antigravity CLI. The Claude marketplace fetches the plugin
subdirectory. ChatGPT and Codex share one package with an older Codex manifest.
Both Google clients use the same remote endpoint. No sign-in is needed.
Calculation methods and results are unchanged.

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
