Status: final copy for owner approval (PR #274)

# Package: Offshore wind farms, Part 1A (Fri 18 Dec)

- **Newsletter title**: What an offshore wind farm costs, and what decides if it gets built
- **Subtitle**: Energy Street · Offshore wind · Part 1A
- **Short summary**: A fixed-bottom offshore wind farm costs about USD 5,400 per kW to build in the US, which makes power at about USD 117 per MWh. Only a third of the build cost is the turbine.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), spec `cover.json`, source `cover.html`. Motif: wind.
- **Profile post text**: as in `post.txt`. It carries the page link and three hashtags, as asked for this release:

```
What an offshore wind farm costs, and what decides if it gets built

A fixed-bottom offshore wind farm costs about USD 5,400 per kW to build in the US. That makes power at about USD 117 per MWh, and only a third of the build cost is the turbine.

The figures are from NREL's 2024 reference farm: 600 MW in 34 m of water, in 2023 dollars.

- Turbine: USD 1,770 per kW, 33% of the total.
- Foundations, cables, the offshore substation and installation: 43%.
- Risk and finance: 19%.
- Installing the farm costs more than its foundations: USD 830 per kW against USD 789.

A good cost per kW does not get a farm built. Five things decide that:

1. A lease. US federal waters have been closed to new wind leases since January 2025.
2. A buyer at a price that works. Eight US projects cancelled their power contracts when costs rose.
3. A subsidy or tax credit.
4. A wire to the grid. In 2024 more than 500 GW of wind was waiting for a grid connection assessment in nine European countries.
5. Politics that hold still. In December 2025 five US farms under construction were told to stop work. Courts let all five restart by 2 February 2026.

Part 1A has the cost build-up, the world average cost from 2010 to 2024 and a timeline of ten policy events, with sources:
https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html

#OffshoreWind #OffshoreEngineering #TheDeckhandChronicles
```

- **Website page**: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html (not live until PR #274, branch `desk/wind1`, is merged and deployed).
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`, then `Interactive version with clickable charts: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html`, then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (page order; PNGs are in `assets/articles/offshore-wind-farms-what-goes-in-cost-and-limits/infographics/`):
  1. Figure 1. What a US reference farm costs, and how that becomes a price for power (`offshore-wind-part-1a.png`; also the summary graphic)
  2. Figure 2. World average cost to build offshore wind, 2010 to 2024 (`offshore-wind-cost-2010-2024.png`)
  3. Figure 3. Ten policy events that moved offshore wind, 2022 to 2026 (`offshore-wind-policy-timeline.png`)
- **Order**: merge and deploy the page first, then post, so the link works.
- **Sign-off**: the pages read `Revised draft for owner review, 18 Dec 2026`. Change to `Approved: Vamsee Achanta, <date>` at approval, before the merge.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py` and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.

## Link check (18 Dec 2026)

Every external link on the lead page, one retry on any non-2xx. 18 of 21 return 200.

| Status | URL | Note |
|---|---|---|
| not live yet | https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html | Article page; 404 until the PR merges and deploys |
| 200 | https://ag.ny.gov/sites/default/files/court-filings/new-york-et-al-v-u.s-department-of-the-interior-complaint-2026.pdf | OK |
| 200 | https://assets.publishing.service.gov.uk/media/64fa0473fdc5d10014fce820/cfd-ar5-results.pdf | OK |
| 200 | https://assets.publishing.service.gov.uk/media/6966861de8c04eb2919f773a/contracts-for-difference-allocation-round-7-results-.pdf | OK |
| 200 | https://doi.gov/pressreleases/trump-administration-protects-us-national-security-pausing-offshore-wind-leases | OK |
| 200 | https://ens.dk/en/press/danish-energy-agency-opens-tenders-three-new-danish-offshore-wind-farms | OK |
| 200 | https://github.com/vamseeachanta/worldenergydata/tree/6af745ea/src/worldenergydata/wind | OK |
| 200 | https://guidetoanoffshorewindfarm.com/wind-farm-costs/ | OK |
| 200 | https://windeurope.org/?p=39322 | OK |
| 200 | https://windeurope.org/?p=45144 | OK |
| 200 | https://www.eia.gov/electricity/data/eia860m/ | OK |
| 200 | https://www.en.kefm.dk/news/news-archive/2026/aug/vattenfall-vindkraft-as-to-build-off-shore-wind-farms-in-the-north-sea-and-kattegat | OK |
| 200 | https://www.everycrsreport.com/reports/IF13034.html | OK |
| 200 | https://www.gov.uk/government/publications/contracts-for-difference-cfd-allocation-round-6-results/contracts-for-difference-cfd-allocation-round-6-results-accessible-webpage | OK |
| 200 | https://www.irena.org/-/media/Files/IRENA/Agency/Publication/2025/Jul/IRENA_TEC_RPGC_in_2024_2025.pdf | OK |
| 200 | https://www.irs.gov/pub/irs-drop/n-25-42.pdf | OK |
| 200 | https://www.osti.gov/servlets/purl/2434294 | OK |
| 200 | https://www.osti.gov/servlets/purl/2479271 | OK |
| 200 | https://www.whitehouse.gov/presidential-actions/2025/01/temporary-withdrawal-of-all-areas-on-the-outer-continental-shelf-from-offshore-wind-leasing-and-review-of-the-federal-governments-leasing-and-permitting-practices-for-wind-projects/ | OK |
| 403 | https://www.bcg.com/publications/2025/offshore-wind-industry-update | 403 to automated client (site blocks bots); check in a browser |
| 403 | https://www.gtlaw-environmentalandenergy.com/2026/01/articles/offshore-wind/court-lifts-stop-work-orders-for-three-paused-offshore-wind-projects/ | 403 to automated client (site blocks bots); check in a browser |
| 500 | https://www.linkedin.com/newsletters/7531065859318972417/ | LinkedIn answers 500 to unsigned clients; same link as the released pages |
