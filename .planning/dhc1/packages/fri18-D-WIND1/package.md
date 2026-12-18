Status: draft for owner approval (PR #274 at db12912)

# Package: Offshore wind farms, Part 1 (Fri 18 Dec)

- **Newsletter title**: Offshore wind farms: what goes in, what it costs and what limits them
- **Subtitle**: Energy Street · Offshore wind · Part 1
- **Short summary**: A fixed-bottom offshore wind farm costs about USD 5,400 per kW in NREL's 2024 US reference case, all in. The binding limits sit outside the turbine.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), spec `cover.json`, source `cover.html`. Motif: wind.
- **Profile post text**: as in `post.txt`:

```
Offshore wind farms: what goes in, what it costs and what limits them

- A fixed-bottom offshore wind farm costs about USD 5,400 per kW in NREL's 2024 US reference case, all in. The turbine is a third of that (USD 1,770 per kW).
- From 2023 to 2025 the cost curve turned. Inflation, interest rates and supply chain prices cancelled or reset at least eight US offtake contracts, halted a 1.4 GW UK project and left one UK auction with no offshore wind at all.
- The binding limits sit outside the turbine. Grid connections, installation vessels, ports, transformers and cables, permits and policy set the date and much of the cost.

#TheDeckhandChronicles #OffshoreWind #OffshoreEngineering #RenewableEnergy #Energy
```

- **Website page**: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html (not live yet; PR #274, branch `desk/wind1`, head db12912).
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`, then `Interactive version with clickable charts: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html`, then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (page order; each a 1,200 px image, title kept as text):
  1. Figure 1. Schematic layout of a generic 360 MW fixed-bottom offshore wind farm
  2. Figure 2. Capital cost of the NREL fixed-bottom reference farm by item, 2023 USD per kW
  3. Table 1. Capital cost per MW for the BVG Associates UK reference farm in 2024 GBP
  4. Figure 3. Capital cost per kW of offshore wind from three public sources
  5. Table 2. Public cost points per unit of capacity and their basis
  6. Figure 4. Cost, cancellation and policy events, July 2023 to November 2026
  7. Table 3. Constraints on offshore wind farms, with one public measure each
  8. Table 4. Engineering checks and examples by farm element
- **Interactive-only wording**: none found ("click", "hover", "toggle" occur only in page CSS).
- **House-format gaps for the article's own job (PR #274) to fix; not fixed here**:
  - No masthead line ("The Deckhand Chronicles is AceEngineer's newsletter on using AI in everyday engineering work.").
  - No tagline `Make engineering enjoyable again` on the page (all three released examples carry it).
  - No summary graphic at the top (the edition places the tagline and interactive line under it; HSE1 uses `#deckhand-opening`). Figure 1 or 2 could serve; the job should decide.
  - No series road map (the mudmat page carries "The Deckhand Chronicles road map · Series: ..."); the page has only the label "Energy Street · Offshore wind · Part 1".
  - No byline or date line on the page (E and F carry one).
  - Sign-off `Approved: Vamsee Achanta, <date>` absent: add at approval.
  - Follow line: present and exact.
  - No em or en dashes in the page.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.
- **Internal links** (relative, all on main): mudmat-installation-weather-windows.html, sn-curves-stress-concentration-girth-weld-fatigue.html, fracture-mechanics-fundamentals.html, ../calculators/fatigue-sn-curve.html, anode-design-for-offshore-assets.html.

## Link check (16 Dec 2026)

curl -sS -o /dev/null -L -m 30 -A "Mozilla/5.0", one retry on any non-2xx. 25 of 28 article links return 2xx.

| Status | URL | Note |
|---|---|---|
| not live yet | https://www.aceengineer.com/blog/offshore-wind-farms-what-goes-in-cost-and-limits.html | Article page, this job; 404 until PR merges and deploys |
| 200 | https://www.osti.gov/servlets/purl/2479271 | OK |
| 200 | https://guidetoanoffshorewindfarm.com/wind-farm-costs/ | OK |
| 200 | https://www.irena.org/-/media/Files/IRENA/Agency/Publication/2025/Jul/IRENA_TEC_RPGC_in_2024_Summary_2025.pdf | OK |
| 200 | https://www.osti.gov/servlets/purl/2434294 | OK |
| 200 | https://www.scottishrenewables.com/news/1338-vattenfall-stops-development-of-norfolk-boreas | OK |
| 200 | https://assets.publishing.service.gov.uk/media/64fa0473fdc5d10014fce820/cfd-ar5-results.pdf | OK |
| 403/retry:403 | https://orsted.com/en/company-announcement-list/2023/10/oersted-ceases-development-of-its-us-offshore-wind-73751 | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.equinor.com/news/20240103-empire-wind-2-offshore-wind-project-announces-reset | OK |
| 200 | https://www.gov.uk/government/publications/contracts-for-difference-cfd-allocation-round-6-results/contracts-for-difference-cfd-allocation-round-6-results-accessible-webpage | OK |
| 200 | https://assets.publishing.service.gov.uk/media/6966861de8c04eb2919f773a/contracts-for-difference-allocation-round-7-results-.pdf | OK |
| 200 | https://equinor.com/news/20250417-suspends-offshore-construction-activities-empire-wind | OK |
| 200 | https://www.boem.gov/renewable-energy/directorsorder-20250822pdf | OK |
| 200 | https://doi.gov/pressreleases/trump-administration-protects-us-national-security-pausing-offshore-wind-leases | OK |
| 403/retry:403 | https://www.bcg.com/publications/2025/offshore-wind-industry-update | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://about.bnef.com/?p=16654 | OK |
| 200 | https://windeurope.org/news/offshore-wind-making-waves-as-polish-fid-lifts-capacity-financed-in-2025-to-5-6-gw/ | OK |
| 200 | https://www.rwe.com/en/investor-relations/financial-calendar-and-publications/news-and-ad-hoc-announcements/news/news-2026-11-11_a/ | OK |
| 200 | https://windeurope.org/news/europe-invested-45bn-in-new-wind-energy-in-2025-market-tampering-would-put-future-investments-at-acute-risk/ | OK |
| 200 | https://windeurope.org/?p=39322 | OK |
| 200 | https://woodmac.com/news/opinion/4-years-into-a-difficult-transformers-market-in-the-us-is-there-a-potential-end-in-sight | OK |
| 200 | https://www.boem.gov/vineyard-wind | OK |
| 200 | https://www.omterra.com/global/en/home/press-releases/excellent-performance-of-conventional-businesses-in-fiscal-year.html | OK |
| 200 | https://assets.siemens-energy.com/dam/17e152fd-ddd4-4c4f-883f-b22e01021076/2024-11-13-Shareholder-Letter-Q4-FY2024-EN_final-pdf_Original%20file.pdf | OK |
| 200 | https://guidetoanoffshorewindfarm.com/guide/b-balance-of-plant/b-1-cables/b-1-2-array-cable/ | OK |
| 200 | https://guidetoanoffshorewindfarm.com/guide/b-balance-of-plant/b-1-cables/b-1-1-export-cable/ | OK |
| 200 | https://www.prysmian.com/sites/www.prysmian.com/files/2024-03/leaflet_submarine_epr_66%20Kv_%20final_0.pdf | OK |
| 200 | https://www.energy.gov/sites/default/files/2014/04/f15/amo_motors_guidebook_web.pdf#page=124 | OK |
| 500/retry:500 | https://www.linkedin.com/newsletters/7531065859318972417/ | LinkedIn answers 500 to unsigned clients; same link as the released pages; treated as OK |

Package text links: the site URL above (not live yet) and the LinkedIn newsletter URL in the follow line (same as in the article).
