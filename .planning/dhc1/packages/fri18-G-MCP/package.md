# Package: Engineering calculations inside ChatGPT and Claude (Fri 18 Dec, key G)

**Status: draft for owner approval.** Not approved; the page sign-off reads "Draft for owner review, 16 Dec 2026".

- **Newsletter title**: Engineering calculations inside ChatGPT and Claude
- **Subtitle**: Engineering tools for AI assistants
- **Short summary**: One public MCP server gives ChatGPT and Claude ten read-only engineering screening tools. Live runs return a mooring line tension of 1,962 kN at 60.0° and an X65 pipe burst pressure of 35.97 MPa, each with method, limits and a screening notice.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), motif "calc", kicker "The Deckhand Chronicles · Main Street · Working with AI models". Motif text checked against the live results of 16 Dec 2026: "H = 981 kN, z = 100 m", "T = 1,962 kN at 60.0°", "p_b = 35.97 MPa" all match. No change needed.
- **Profile post text**: as in `post.txt` (fact title line, three fact bullets, five hashtags; no links).
- **Website page**: https://www.aceengineer.com/blog/engineering-calculations-inside-chatgpt-and-claude.html , file `content/blog/engineering-calculations-inside-chatgpt-and-claude.html` on branch desk/dhc1 (not committed yet; the lead commits). datePublished 2026-12-18.
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`
  - `Interactive version with clickable charts: https://www.aceengineer.com/blog/engineering-calculations-inside-chatgpt-and-claude.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/engineering-calculations-inside-chatgpt-and-claude.html` then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (1,200 px export):
  - `figure-1`: Figure 1. The request path from a chat app to the MCP server and back (inline SVG)
  - `table-1`: Table 1. The ten tools, from the server's live tool list, 16 December 2026
  - `table-2`: Table 2. Inputs and outputs of the two live calls, rounded
  - The Claude Code command in Section 6 is a code block; keep it as text in the edition.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.

## Live data used (16 Dec 2026, about 15:47 UTC, JSON-RPC POST to https://www.aceengineer.com/api/mcp)

- `tools/list`: 10 tools (sn_fatigue_life, weather_window, cathodic_protection_anode_design, decline_and_eur, bsee_production_lookup, pipe_burst, submerged_pipe_weight, mooring_catenary, scatter_workability, stability_weight). Same as the 15:43 UTC list.
- `mooring_catenary` (H 981 kN, height 100 m, length 500 m, weight 1000 kg/m): fairlead tension 1962 kN, angle 60.0°, reach 131.696 m, arc 173.205 m, grounded 326.795 m, catenary parameter 100 m, touchdown tension 981 kN; no warnings.
- `pipe_burst` (D 0.32385 m, t 0.0127 m, SMYS 448.16, SMTS 530.9 MPa): burst 35.9655 MPa, D/t 25.5, thin_wall; no warnings.
- Both results identical to the 15:43 UTC calls; both carry the notice "Screening result. Verify with a qualified engineer before use." The `wiki_path` field in the pipe_burst citation is not quoted anywhere.

## Link check (16 Dec 2026, curl -L -A "Mozilla/5.0", retried once on non-200)

| URL | Status |
|---|---|
| https://www.aceengineer.com/mcp/ | 200 |
| https://github.com/vamseeachanta/aceengineer-website/tree/main/mcp-server | 200 |
| https://github.com/vamseeachanta/digitalmodel | 200 |
| https://phys.libretexts.org/@go/page/92208 | 200 |
| https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp | 200 |
| https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt | 200 |
| https://www.linkedin.com/newsletters/7531065859318972417/ | 500 to signed-out clients (same fixed follow-line URL as every released page; check signed in) |
| https://www.aceengineer.com/api/mcp (shown as text, not linked) | 405 to GET, as the server page says; POST tools/list returns 200 |
| https://www.aceengineer.com/blog/engineering-calculations-inside-chatgpt-and-claude.html | 404, not live yet |
