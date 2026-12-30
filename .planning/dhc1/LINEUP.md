# The Deckhand Chronicles: end-of-year line-up (DHC1, 16 Dec 2026)

Not published. Slots are 1:00 to 2:00 p.m. US Central; editions 30 minutes apart, at most 4 a day.
Week 52 is a holiday week. Package folders are under `.planning/dhc1/packages/`; format in `PACKAGE-FORMAT.md`.

| Slot | Article | Status | Owner to do | Site page | Package |
|---|---|---|---|---|---|
| Wed 16 Dec | C6 Gulf of America well interventions (Life of a Gulf of America well, Part 5) | Out | Nothing | live, 200 | (released earlier) |
| Thu 17 Dec | A. US offshore injury rates and causes, 2013 to 2024 (HSE2 r2.4) | Approved; page and package built | Post only. Confirm approval date (16 Dec used) | `content/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html` (branch desk/dhc1) | `thu17-A-HSE2/` |
| Thu 17 Dec | B. Wait on weather: wave persistence, monthly windows and campaign waiting time (Offshore installation optimization Part 2, WOW3 r3) | Approved; page and package built | Post only. Confirm approval date (9 Dec used) | `content/blog/wait-on-weather-wave-persistence-monthly-windows.html` (desk/dhc1) | `thu17-B-WOW3/` |
| Thu 17 Dec | C. Run, rerate or repair: API 579-1 Levels 1 to 3 (Fitness for service Part 1, PV-FFS r1.8) | Approved (r1.6, 4 Dec); page and package built | Post only. Confirm the renumbered road map | `content/blog/run-rerate-or-repair-api-579-pressure-vessel.html` (desk/dhc1) | `thu17-C-PVFFS/` |
| Fri 18 Dec | D. What an offshore wind farm costs, and what decides if it gets built (Offshore wind Part 1A) | Final copy for owner, PR #274; package rebuilt 18 Dec | Approve, then post | PR #274 | `fri18-D-WIND1/` |
| Fri 18 Dec | E. LNG export terminals as megaprojects | Draft, PR #271 at c4c6221; package built | Approve, then post. One broken source link to fix first | PR #271 | `fri18-E-LNG1/` |
| Fri 18 Dec | F. AI data centers as megaprojects | Draft, PR #272 at 1e625cf; package built | Approve, then post | PR #272 | `fri18-F-DC1/` |
| Fri 18 Dec | G. Engineering calculations inside ChatGPT and Claude (new, report style) | Draft; page and package built | Approve, then post | `content/blog/engineering-calculations-inside-chatgpt-and-claude.html` (branch desk/dhc1-g) | `fri18-G-MCP/` |
| Fri 18 Dec, last slot | H. Weekly edition W51 with year-end note | Draft; package built | Approve, then post | none (LinkedIn only) | `fri18-H-W51/` |

Friday has five editions (D to H) against the 4-a-day cap: move one to Mon 21 Dec or drop it, or accept five.
Order inside Friday: D, E, F, G, then H last.

## Before each slot (desk)

1. Merge the site page PR and check the page returns 200 (A to C: desk/dhc1; G: desk/dhc1-g; D to F: their own PRs).
2. Build the edition from the site page (`to_linkedin.py`, `flatten.py`, figure PNGs), add `cover.png`, `title.txt`, `post.txt`.
3. Owner presses Publish or Schedule. Record the LinkedIn URL.
4. Back-updates: mudmat page road map Part 2 links to B; fracture mechanics and S-N curves road maps Part 1 link to C; HSE1 road map points to A if the owner links the two series.

## Open points for the owner

- A: approved text says Part 1 of "Learning from failures and incidents" is "planned and not yet released", while HSE1 went out on 11 Dec as Part 1 of the HSE road map. Release as approved, or reconcile first.
- B: the desk called it "wait on weather part 3"; the approved text is Part 2 of Offshore installation optimization. Page and package say Part 2.
- C: the road map (added after approval, in r1.8) is renumbered to match the published series (S-N curves is Part 4). Part 1 goes out after Parts 2 and 4.
- C: approved text says the example was prepared "for a prospective client"; no client is named.
- E: worldenergydata link to `MEGAPROJECTS_LNG_EXPORT_TERMINALS.md` on main is 404 until worldenergydata PR #2255 merges (or pin the commit, as F does).
- D to F: house-format gaps for their own jobs: no masthead line, no tagline, no sign-off; D has no road map; E figures numbered out of page order and one "Hover" caption; F `<title>` shorter than its H1.
- Hashtag bank not readable here; hashtags are picked per article.
