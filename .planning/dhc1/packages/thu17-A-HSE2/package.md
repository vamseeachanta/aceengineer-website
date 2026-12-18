# Package: US Offshore Injury Rates and Causes, 2013 to 2024 (Thu 17 Dec, key A, HSE2)

**Status: approved r2.4.** The source holds no approval date, so the sign-off reads "Approved: Vamsee Achanta, 16 Dec 2026". The owner should confirm that date.

- **Newsletter title**: US Offshore Injury Rates and Causes, 2013 to 2024
- **Subtitle**: Learning from failures and incidents · Part 2
- **Short summary**: Reported US offshore injury rates rose from 2.30 per million work hours in 2013 to 3.19 in 2024 in BSEE workbooks; medical-treatment cases drove most of the rise (0.61 to 1.26), while the lost-time rate was 0.98 in 2013 and 1.00 in 2024. (This is the first approved fact bullet, word for word.)
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720). Motif "bars", kicker "The Deckhand Chronicles · Health, safety and environment", subtitle moved up (`subtitle_top` 262). Title on two lines, nothing overlaps.
- **Profile post text**: as in `post.txt`. The fact title line is the article title; the three bullets are the article's "Three facts from the public record", word for word; five hashtags; no links.
- **Website page**: https://www.aceengineer.com/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html , file `content/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html` on branch desk/dhc1 (not committed yet; the lead commits). datePublished and dateModified 2026-12-17.
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`
  - `Interactive version with clickable charts: https://www.aceengineer.com/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html` then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (1,200 px export):
  - `summary`: Summary. US offshore injury rate, lost-time mechanisms and deaths, 2013 to 2024
  - `figure-1a`: Figure 1a. Injured people per million hours, offshore (US), 2013 to 2024
  - `figure-1b`: Figure 1b. Yearly and five-year mean injury rates, offshore (US), 2013 to 2024
  - `figure-1c`: Figure 1c. Days-away, restricted or transfer (DART) injury rates, offshore (US), 1999 to 2024
  - `figure-1d`: Figure 1d. Work hours, offshore (US), 2007 to 2024
  - `figure-2a`: Figure 2a. Injury mechanisms, lost-time and other recordable incidents, offshore (US), 2013 to 2024
  - `figure-2b`: Figure 2b. Work-related deaths by mechanism, offshore (US), 2013 to 2024
  - `figure-3a`: Figure 3a. Deaths in the BSEE incident workbooks, offshore (US), 2013 to 2024
  - `figure-3b`: Figure 3b. Occupational deaths in the BSEE performance slides, offshore (US), 2010 to 2024
  - `road`: The Deckhand Chronicles road map (three cards)
  - The article has no data tables. The footnotes "Select a legend item to hide or show ...; hover a bar for its value." (Figures 1a, 1b, 1c, 2a, 3a) only fit the interactive page; leave them out of the edition.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.

## Open point for the owner: Part 1 and the series name

- This article (approved text, intro): "This is Part 2 of the series Learning from failures and incidents. Part 1, planned and not yet released, will count the public offshore (US) incident record for people, the environment and equipment." Its road map: "This article is Part 2 of three in Learning from failures and incidents"; card "Part 1 (planned, not yet released): Offshore HSE data: public sources and coded failure history by asset."
- HSE1 (out 11 Dec, `hse-statistics-reading-an-incident.html`): "HSE statistics and engineering impact", "Part 1 of 9: Reading an incident", label "Energy Street · Health, safety and environment", series status "the HSE road map", which lists Part 2 as "What gets reported" (planned).
- Left as approved; not fixed here.

## Link check (16 Dec 2026, curl -L -A "Mozilla/5.0", retried once on non-200)

| URL | Status |
|---|---|
| https://www.bsee.gov/stats-facts/offshore-incident-statistics | 200 |
| https://www.bsee.gov/sites/bsee.gov/files/summary-of-ocs-performance-measures-2007-2017.pdf | 200 |
| https://www.bsee.gov/sites/default/files/2023-02/performance-data-table-2010-2021-10-26-2022.pdf | 200 |
| https://www.bsee.gov/system/files/2025-09/Performance%20Metrics%20Slides%20FY%202024.pdf | 200 |
| https://www.bsee.gov/sites/bsee.gov/files/reports/ocs-perf-meas-charts-cy-2015-1.pdf | 200 |
| https://www.bsee.gov/sites/bsee.gov/files/reports/blowout-prevention/ocsincidents1956to1990-pdf.pdf | 200 |
| https://www.govinfo.gov/content/pkg/FR-2010-10-15/html/2010-25665.htm | 200 |
| https://www.govinfo.gov/content/pkg/FR-2006-04-17/html/06-3611.htm | 200 |
| https://github.com/vamseeachanta/worldenergydata/blob/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review/README.md#method | 200 (heading present) |
| https://github.com/vamseeachanta/worldenergydata/blob/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review/README.md#r21-series-extended-to-each-sources-first-public-year | 200 (heading present) |
| https://github.com/vamseeachanta/worldenergydata/blob/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review/data/mechanism_rubric.md | 200 |
| https://github.com/vamseeachanta/worldenergydata/blob/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review/data/fatal_review.csv | 200 |
| https://github.com/vamseeachanta/worldenergydata/blob/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review/data/sources_r21.csv | 200 |
| https://github.com/vamseeachanta/worldenergydata/tree/6c30c713d6fbd8a738d73a645b0d9afb1a06e027/examples/bsee/hse_incident_review | 200 |
| https://www.linkedin.com/newsletters/7531065859318972417/ | 500 to signed-out clients (same fixed follow-line URL as every released page; check signed in) |
| https://www.aceengineer.com/about.html (JSON-LD author) | 200 |
| https://www.aceengineer.com/assets/img/logo.png (og:image) | 200 |
| https://www.aceengineer.com/blog/us-offshore-injury-rates-and-causes-2013-to-2024.html | 404, not live yet |

No link in the approved text was broken or relative; none was changed.
