# Package: Run, rerate or repair (Thu 17 Dec, key C, PV-FFS)

**Status: approved.** Owner approved r1.6 wording on 4 Dec 2026; release copy built from r1.8. Page sign-off: "Approved: Vamsee Achanta, 4 Dec 2026".

- **Newsletter title**: Run, rerate or repair: API 579-1 Levels 1 to 3 on four corroded areas of one vessel
- **Subtitle**: Fitness-for-service series · Part 1
- **Short summary**: Area A passed Level 1 and Area B passed Level 2 at 1.5 MPa. Area C passed linear-elastic Level 3 at 0.65 MPa, and Area D (4.3 mm minimum assessed wall) required a modeled flush insert repair.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), motif "grid", kicker "The Deckhand Chronicles · Fitness-for-service series, Part 1". Title on 4 lines, no overlap.
- **Profile post text**: as in `post.txt` (title line, the three opening fact bullets verbatim, five hashtags; no links).
- **Website page**: https://www.aceengineer.com/blog/run-rerate-or-repair-api-579-pressure-vessel.html , file `content/blog/run-rerate-or-repair-api-579-pressure-vessel.html` on branch desk/dhc1 (not committed yet; the lead commits). datePublished 2026-12-17.
- **Series order**: Part 1 goes out after Part 2 (Fracture mechanics fundamentals, out 11 Dec) and Part 4 (S-N curves, out earlier).
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`
  - `Interactive version with clickable charts: https://www.aceengineer.com/blog/run-rerate-or-repair-api-579-pressure-vessel.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/run-rerate-or-repair-api-579-pressure-vessel.html` then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (1,200 px export):
  - `fig1` (svg in first figure): Figure 1. Assessment routes and pressure outcomes
  - `fig2`: Figure 2. Assumed metal-loss depth on a common spatial scale
  - `fig3`: Figure 3. Axial critical thickness profiles
  - `fig4`: Figure 4. Reduced pressure by area and assessment level
  - `fig5`: Figure 5. Elastic Level 3 utilization in the refined solid models
  - `fig6`: Figure 6. Sensitivity of longitudinal reduced pressure to six inputs
  - Untitled tables: design basis (Section 1), area grid table (Section 1), elastic limits (Section 2.5), results by area (Section 3), sensitivity table (Section 4). The edition's "Select ... in the legend" hints become plain wording or are dropped.
  - Figure 6 axis title runs past the chart's right edge at every width (approved chart, F5, not changed); check the 1,200 px export.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.

## Link check (16 Dec 2026, curl -L -A "Mozilla/5.0", retried once on non-200)

| URL | Status |
|---|---|
| https://www.aceengineer.com/blog/fracture-mechanics-fundamentals.html (also `#fracture-roadmap-title`, anchor present) | 200 |
| https://www.aceengineer.com/blog/sn-curves-stress-concentration-girth-weld-fatigue.html | 200 |
| https://github.com/vamseeachanta/digitalmodel/tree/a31d2c61642f8f17c060df36ebc8eed369668fd7/src/digitalmodel/asset_integrity/assessment | 200 (504 on first try) |
| https://www.linkedin.com/newsletters/7531065859318972417/ | 500 to signed-out clients (same fixed follow-line URL as every released page) |
| https://www.aceengineer.com/blog/run-rerate-or-repair-api-579-pressure-vessel.html | 404, not live yet |
