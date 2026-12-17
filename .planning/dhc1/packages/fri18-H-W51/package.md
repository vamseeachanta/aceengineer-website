# H. Weekly edition W51 (Fri 18 Dec 2026)

Status: new, for owner approval. Goes on the week's last working slot (playbook section 3), after the Friday articles.

- **Newsletter title:** The Deckhand Chronicles: Week 51, 2026 (`title.txt`)
- **Subtitle:** Weekly edition · the last editions of 2026
- **Short summary:** This week's Deckhand Chronicles articles, from Gulf of America well interventions to a corroded pressure vessel, and what the series road maps cover in January.
- **Tagline:** Make engineering enjoyable again
- **Cover graphic:** `cover.png` (1280 x 720; spec `cover.json`, source `cover.html`)
- **Profile post text:** `post.txt` when D to G go out on Friday; `post-if-friday-drafts-not-approved.txt` when only the Thursday articles went out.
- **Edition body:** `edition.md` (short year-end note, this week's links, what January covers, follow line, footer tagline).
- **Format note:** the W49 and W50 editions are on the desk machines and could not be read from this machine. The layout follows the playbook rule for the weekly edition (a short note, links, and what's next) and the fixed lines of the released pages and the archived editions in `content/newsletter/` ("Deckhand: Make Engineering Enjoyable Again" footer). The desk should match the W50 title pattern if it differs.

## Desk steps

1. Friday after the last article goes out: drop any "This week" line whose article did not go out, and pick the matching post file.
2. Replace each website link with the LinkedIn edition link where the edition exists, keeping the website link as "interactive version" (playbook section 5).
3. Build the edition from `edition.md` with the cover; the owner presses Publish or Schedule.

## Link check (16 Dec 2026, 16:05 UTC)

| URL | Status |
|---|---|
| https://www.aceengineer.com/blog/gulf-of-america-well-interventions-public-data.html | 200 |
| https://www.aceengineer.com/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html | 404, not live yet (A, this branch) |
| https://www.aceengineer.com/blog/wait-on-weather-wave-persistence-monthly-windows.html | 404, not live yet (B, this branch) |
| https://www.aceengineer.com/blog/run-rerate-or-repair-api-579-pressure-vessel.html | 404, not live yet (C, this branch) |
| https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html | 404, not live yet (D, PR #274) |
| https://www.aceengineer.com/blog/lng-export-terminals-megaproject-cost-and-constraints.html | 404, not live yet (E, PR #271) |
| https://www.aceengineer.com/blog/ai-data-center-megaproject-cost-and-constraints.html | 404, not live yet (F, PR #272) |
| https://www.aceengineer.com/blog/engineering-calculations-inside-chatgpt-and-claude.html | 404, not live yet (G, branch desk/dhc1-g) |
| https://www.linkedin.com/newsletters/7531065859318972417/ | 500 to any signed-out client (curl and headless Chrome); the same URL is on every released page. Check signed in. |
