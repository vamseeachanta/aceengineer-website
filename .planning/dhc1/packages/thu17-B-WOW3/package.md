# Thu 17 Dec, B: WOW3 release package

Source: review page r3 (9 Dec 2026), approved by the owner. Sign-off on the site page: "Approved: Vamsee Achanta, 9 Dec 2026"
(the source states no approval date; 9 Dec 2026 is the r3 owner-review date).

- **Newsletter title**: Wait on Weather: Wave Persistence, Monthly Windows and Campaign Waiting Time
- **Subtitle**: Offshore installation optimization · Part 2
- **Short summary**: Fifteen years of start dates (2011 to 2025) at a NOAA buoy in the Bay of Campeche were replayed hour by hour against an assumed 60-hour installation campaign. Counting the share of hours below each wave-height limit estimates 0.8 days of mean waiting, while the hour-by-hour replay gives 3.6 days.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), from `cover.json` (motif wave)
- **Profile post text**: as in `post.txt` (the approved brief without its "Full article: [link when live]" line; hashtags cut from 6 to the first 5, #OffshoreEngineering dropped)
- **Website page**: https://www.aceengineer.com/blog/wait-on-weather-wave-persistence-monthly-windows.html (branch desk/dhc1, `content/blog/wait-on-weather-wave-persistence-monthly-windows.html`)
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`, then
    `Interactive version with clickable charts: https://www.aceengineer.com/blog/wait-on-weather-wave-persistence-monthly-windows.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/wait-on-weather-wave-persistence-monthly-windows.html`, then
    `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (1,200 px each, title kept as text):
  - Figure 1. Set-down window share on the real record against independent hours
  - Key conclusion panel: monthly statistics against the time-series replay
  - Way forward (flow chart)
  - Terms and acronyms used in this article
  - Table 1. ASSUMED installation campaign replayed against the buoy record
  - Table 2. Waiting by start month, percentage estimate against the replay, NOAA NDBC buoy 42055, starts 2011 to 2025
  - Figure 2. Percentage estimate against the replay mean by start month
  - Figure 3. Waiting distribution for March, July and December starts
  - Figure 4. Waiting by activity
  - Figure 5. From the percentage estimate to the campaign replay, mean wait by start month
  - Tools and methods used (Appendix B)
  - Table 3. Starts from 2011 against all starts from 2010, same weather record
  - Table 4. The Part 1 mudmat lift, 12 hours below the 2.125 m trigger, NOAA NDBC buoy 42055, starts 2011 to 2025
  - Figure 6. Mudmat lift at the trigger: percentage estimate against the replay mean by start month
  - Table 5. Part 1 January screen against the hourly replay, NOAA NDBC buoy 42040, January 2024
  - Table 6. Change in the P80 wait for one ASSUMED input changed at a time, starts 2011 to 2025
  - Interactive-only wording to make plain in the edition: the Figure 1 note "In every figure, select a key entry to hide or show its series. The scale stays fixed and at least one series stays visible. Point at a bar or a point for its value."
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.
- **Back-update after release**: Part 1 (`content/blog/mudmat-installation-weather-windows.html`) road map, Part 2 entry: link the title to this page and date it, with a change note.

## Link check (16 Dec 2026, curl -L, GET, retried once on failure)

| URL | Status | Where |
|---|---|---|
| https://www.aceengineer.com/blog/mudmat-installation-weather-windows.html | 200 | page (road map, Section 1, ref [5]) |
| https://www.aceengineer.com/blog/mudmat-installation-weather-windows-forecast-triggers-and-vessel-standby.html | 404 | source only; replaced by the URL above (same document, Part 1) |
| https://www.aceengineer.com/blog/wait-on-weather-wave-persistence-monthly-windows.html | 404, not live yet | package (edition lines) |
| https://www.linkedin.com/newsletters/7531065859318972417/ | 500 | page follow line; LinkedIn refuses automated requests, fixed line used on every released page |
| https://www.ndbc.noaa.gov/station_page.php?station=42055 | 200 | page |
| https://www.ndbc.noaa.gov/station_page.php?station=42040 | 200 | page |
| https://www.ndbc.noaa.gov/data/historical/stdmet/ | 200 | page |
| https://www.ndbc.noaa.gov/faq/measdes.shtml | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/examples/marine_ops/wow1_weather_downtime/README.md | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/examples/marine_ops/wow1_weather_downtime/campaign.yaml | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/examples/marine_ops/wow1_weather_downtime/results.json | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/examples/marine_ops/wow1_weather_downtime/sources.sha256 | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/examples/marine_ops/wow1_weather_downtime/study.py | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/src/digitalmodel/marine_ops/installation/weather_downtime.py | 200 | page |
| https://github.com/vamseeachanta/digitalmodel/blob/7492a7051dceb9a69cf66d7aa42631c72206f369/tests/marine_ops/installation/test_weather_downtime.py | 200 | page |
| https://www.aceengineer.com/assets/img/logo.png | 200 | page head (og:image) |
