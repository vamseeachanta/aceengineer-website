Superseded by `../jan27-LNG-series/`: the article is now a five-part series for January 2027. Do not post this package.

Status: draft for owner approval (PR #271 at c4c6221)

# Package: LNG export terminals as megaprojects, overview (Fri 18 Dec)

- **Newsletter title**: LNG export terminals as megaprojects: what goes in, what they cost, and what limits them
- **Subtitle**: Energy Street · Megaprojects · LNG export terminals, overview (the page states no part number; its series map marks this article "overview")
- **Short summary**: US Gulf Coast projects with published cost or financing totals ranged from about USD 960 to 1,170 per tonne per annum (tpa) of capacity. Eight Australian projects exceeded their combined FID budgets by 35%.
- **Tagline**: Make engineering enjoyable again
- **Cover graphic**: `cover.png` (1280 x 720), spec `cover.json`, source `cover.html`. Motif: plant. The cover splits the title at the colon (title "LNG export terminals as megaprojects", subtitle "What goes in, what they cost, and what limits them"), as the W51 edition does; no words dropped.
- **Profile post text**: as in `post.txt`:

```
LNG export terminals as megaprojects: what goes in, what they cost, and what limits them

- US Gulf Coast projects with published cost or financing totals ranged from about USD 960 to 1,170 per tonne per annum (tpa) of capacity.
- Eight Australian projects exceeded their combined FID budgets by 35%. All eight started late.
- Twelve projects have taken FID but are not yet in full operation, with 134.8 mtpa where capacity is stated. That is about a quarter of global capacity at the end of 2025.

#TheDeckhandChronicles #LNG #Megaprojects #ProjectControls #Energy
```

- **Website page**: https://www.aceengineer.com/blog/lng-export-terminals-megaproject-cost-and-constraints.html (not live yet; PR #271, branch `desk/mplng1`, head c4c6221).
- **Edition lines**:
  - under the summary graphic: `Make engineering enjoyable again`, then `Interactive version with clickable charts: https://www.aceengineer.com/blog/lng-export-terminals-megaproject-cost-and-constraints.html`
  - closing: `Interactive version with clickable charts: https://www.aceengineer.com/blog/lng-export-terminals-megaproject-cost-and-constraints.html`, then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition** (page order; each a 1,200 px image, title kept as text). Note the page shows them out of number order:
  1. Figure 2. Block flow of an LNG export terminal, with the average share of plant cost for each block
  2. Table 2. Rio Grande LNG Phase 1: how the USD 18.4 billion was reported at FID, July 2023
  3. Figure 1. Reported capital cost per tonne per annum of capacity, by project and year of FID
  4. Table 1. Reported capital cost and cost per tpa, by year of FID
  5. Figure 4. Sanctioned LNG export projects not yet in full operation: capacity by expected first LNG
  6. Table 5. Sanctioned LNG export projects not yet in full operation, from the worldenergydata table
  7. Table 6. Not yet in the table: projects sanctioned in 2025 and 2026, and named projects with a stated FID target
  8. Table 3. LNG projects: budget at FID against latest reported cost, and first cargo against plan
  9. Figure 3. Four separate changes to a USD 10.5 billion plant estimate
  10. Table 4. Cost of a 10 mtpa terminal under four separate assumptions
  - The series map box at the top (six parts with status) is text; carry it as text or as one more image.
- **Interactive-only wording**: Figure 1 caption, "Hover over a row for its values." In the edition this becomes plain wording, for example "Table 1 gives every value."
- **House-format gaps for the article's own job (PR #271) to fix; not fixed here**:
  - No masthead line ("The Deckhand Chronicles is AceEngineer's newsletter on using AI in everyday engineering work.").
  - No tagline `Make engineering enjoyable again` on the page.
  - No summary graphic at the top for the edition lines to sit under.
  - Figures and tables are numbered out of page order (Figure 2 and Table 2 come before Figure 1 and Table 1; Tables 5 and 6 before Table 3; Figure 4 before Figure 3).
  - Series map present but without the house heading "The Deckhand Chronicles road map · Series: ...", and no part number.
  - Sign-off `Approved: Vamsee Achanta, <date>` absent: add at approval.
  - Follow line: present and exact.
  - No em or en dashes in the page.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built on the desk machine from the site page; the owner presses Publish or Schedule.
- **Internal links** (relative, both on main): shenandoah-intrinsic-value-handover-value.html, typhoon-tension-leg-platform-hurricane-rita.html.

## Link check (16 Dec 2026)

curl -sS -o /dev/null -L -m 30 -A "Mozilla/5.0", one retry on any non-2xx. 87 of 104 article links return 2xx.

| Status | URL | Note |
|---|---|---|
| not live yet | https://www.aceengineer.com/blog/lng-export-terminals-megaproject-cost-and-constraints.html | Article page, this job; 404 until PR merges and deploys |
| 404/retry:404 | https://github.com/vamseeachanta/worldenergydata/blob/main/data/modules/cost/curated/MEGAPROJECTS_LNG_EXPORT_TERMINALS.md | BROKEN until worldenergydata PR #2255 (branch desk/mpds1) merges: the file exists only at commit 7238b93d on that open PR. Fix in the article: merge #2255 first, or pin the link to commit 7238b93ded38ba3bf3669fc112134cd70e31163c as Part F does |
| 200 | https://www.accr.org.au/downloads/accr_lnggrowthwave_271123.pdf | OK |
| 200 | https://maritime-executive.com/article/Chevron-Sees-Cost-Jump-at-Australia-Gorgon-LNG-Project-2013-12-12 | OK |
| 200 | https://www.industryweek.com/operations/energy-management/article/21971352/chevrons-54-billion-gorgon-lng-project-starts-production | OK |
| 403/retry:403 | https://www.oxfordenergy.org/wpcms/wp-content/uploads/2014/02/NG-83.pdf | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://images.connaissancedesenergies.org/articles/pdf-actualites/1763396210-1747916410-igu-world-lng-report-2025.pdf | OK |
| 200 | https://igu.org/igu-reports/2025-world-lng-report | OK |
| 200 | https://www.ten.com/en/case-studies/qatarenergy-north-field-east-nfe | OK |
| 403/retry:403 | https://corporate.exxonmobil.com/news/news-releases/2019/0205_exxonmobil-qatar-petroleum-to-proceed-with-golden-pass-lng-export-project | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://ventureglobal.com/?p=323 | OK |
| 200 | https://www.ge.com/news/press-releases/lng-canada-selects-ge-oil-gas-high-efficiency-lms100-gas-turbine-compressor-0 | OK |
| 200 | https://www.turbomachinerymag.com/view/baker-hughes-supplies-compressors-gas-turbines-for-woodside-louisiana-lng-liquefaction | OK |
| 200 | https://www.gevernova.com/power-conversion/case-study/full-electric-solution-for-LNG-liquefaction-trains | OK |
| 200 | https://lngprime.com/americas/nextdecade-takes-rio-grande-lng-fid/85994 | OK |
| 403/retry:403 | https://investors.next-decade.com/news-releases/news-release-details/nextdecade-announces-positive-final-investment-decision-rio/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 403/retry:403 | https://www.oxfordenergy.org/wpcms/wp-content/uploads/2018/10/LNG-Plant-Cost-Reduction-2014%E2%80%9318-NG137.pdf | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://en.prnasia.com/story/255137-0.shtml | OK |
| 200 | https://www.environmentenergyleader.com/stories/the-golden-pass-lng-project-bankruptcy-cost-overruns-and-corporate-clash,45045 | OK |
| 200 | https://gcaptain.com/us-lng-exporters-push-forward-new-projects-despite-trade-war-uncertainty/ | OK |
| 200 | https://www.ogj.com/exploration-development/article/14197042/qatar-petroleum-takes-fid-on-north-field-east | OK |
| 200 | https://maritime-executive.com/article/anadarko-takes-mozambique-lng-final-investment-decision | OK |
| 200 | https://jpt.spe.org/eni-finalizes-mozambique-flng-investment-contract-rollouts-begin | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/17276551/gorgon-lng-partners-given-final-investment-approval | OK |
| 200 | https://gcaptain.com/bg-group-starts-lng-shipments-20-billion-australian-project | OK |
| 200 | https://tradewindsnews.com/lng-markets/costs-rise-for-bg-on-curtis-island/1-1-309542 | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/17264883/santos-led-jv-gives-final-nod-to-gladstone-lng-project | OK |
| 200 | https://announcements.asx.com.au/asxpdf/20110113/pdf/41w57sh316rt34.pdf | OK |
| 200 | https://announcements.asx.com.au/asxpdf/20120704/pdf/427762wkb7v5z6.pdf | OK |
| 200 | https://www.enerdata.net/publications/daily-energy-news/chevron-makes-fid-wheatstone-lng-project-australia.html | OK |
| 200 | https://www.enerdata.net/publications/daily-energy-news/wheatstone-lng-project-costs-escalate-us5bn-us34bn-australia.html | OK |
| 200 | https://www.boilingcold.com.au/after-prelude-few-win-from-shells-floating-lng/ | OK |
| 200 | https://inpex.com.au/news-and-updates/media-centre/media-releases/final-investment-decision-on-ichthys-lng-project | OK |
| 200 | https://www.lngindustry.com/liquid-natural-gas/08022018/ichthys-lng-project-costs-blow-out-further/ | OK |
| 200 | https://www.naturalgasworld.com/ichthys-cost-balloons-66720 | OK |
| 200 | https://www.ogj.com/articles/2018/10/shell-makes-lng-canada-fid-coastal-gaslink-pipeline-advances.html | OK |
| 200 | https://pm.gc.ca/en/news/news-releases/2018/10/02/government-canada-welcomes-largest-private-sector-investment-project | OK |
| 200 | https://offshore-mag.com/field-development/article/14035015/anadarko-sanctions-mozambique-lng-project | OK |
| 200 | https://lngprime.com/contracts-and-tenders/qatarenergy-awards-10-billion-nfs-lng-contract/81712 | OK |
| 200 | https://lngir.cheniere.com/news-events/press-releases/detail/252/cheniere-announces-positive-final-investment-decision-on | OK |
| 403/retry:403 | https://www.newswire.ca/news-releases/venture-global-announces-final-investment-decision-and-financial-close-for-plaquemines-lng-858431227.html | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://jpt.spe.org/venture-global-reaches-fid-on-plaquemines-lng-phase-two | OK |
| 200 | https://ventureglobal.com/?p=5067 | OK |
| 403/retry:403 | https://investor.sempra.com/static-files/2fe9d903-1810-4817-8ae7-a098d6fc9b5e | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/14291263/sempra-reaches-fid-for-port-arthur-lng-phase-1 | OK |
| 200 | https://www.woodside.com/docs/default-source/asx-announcements/2025/028-woodside-approves-louisiana-lng-development.pdf | OK |
| 200 | https://worldoil.com/news/2025/7/28/venture-global-reaches-15-1-billion-investment-decision-for-cp2-lng/ | OK |
| 403/retry:403 | https://www.sec.gov/Archives/edgar/data/1612720/000162828025041869/pressrelease-train4fid.htm | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 403/retry:403 | https://www.sec.gov/Archives/edgar/data/1612720/000161272025000021/a20251016pressrelease.htm | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.equinor.com/news/archive/2002/12/13/SnohvitCostFrameworkIncreased | OK |
| 200 | https://www.equinor.com/en/news/archive/2005/09/16/StatoilIncreasedCostsandDelayedStartForSnhvit.html | OK |
| 200 | https://www.equinor.com/news/archive/2007/10/20/LngShipSnohvit | OK |
| 200 | https://www.ogj.com/articles/2005/07/sakhalin-ii-phase-2-cost-estimate-rising.html | OK |
| 200 | https://www.ogj.com/pipelines-transportation/article/17275594/sakhalin-energy-exports-first-lng-cargo-to-japan | OK |
| 403/retry:403 | https://boereport.com/2016/03/20/first-chevron-gorgon-lng-cargo-departs-for-japan/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://investor.exxonmobil.com/company-information/press-releases/detail/870/papua-new-guinea-lng-project-clears-final-conditions-to | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/17273555/papua-new-guinea-lng-project-increases-capacity-capital-cost | OK |
| 200 | https://investor.exxonmobil.com/company-information/press-releases/detail/559/exxonmobil-ships-first-cargo-from-png-lng-project | OK |
| 200 | https://www.thestar.com.my/business/business-news/2012/06/28/santos-lng-project-cost-blows-out-to-us185bil | OK |
| 200 | https://ogj.com/pipelines-transportation/article/17288761/chevron-ships-first-lng-cargo-from-wheatstone | OK |
| 200 | https://ogj.com/pipelines-transportation/article/17249790/first-cargo-ships-from-australia-pacific-lng-project | OK |
| 200 | https://naturalgasworld.com/shells-prelude-flng-ships-first-cargo-70571 | OK |
| 200 | https://inpex.com.au/news-and-updates/media-centre/media-releases/inpex-confirms-first-lng-cargo-from-ichthys-lng-project | OK |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=67564 | OK |
| 200 | https://www.rigzone.com/news/qatarenergy_exxonmobil_ship_1st_cargo_from_texas_lng_project-23-apr-2026-183520-article/ | OK |
| 403/retry:403 | https://www.newswire.ca/news-releases/first-cargo-puts-canada-on-the-map-of-lng-exporting-nations-827062948.html | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://jpt.spe.org/totalenergies-lifts-force-majeure-on-mozambique-lng | OK |
| 200 | https://www.ogj.com/pipelines-transportation/article/17251609/chevrons-wheatstone-project-faces-6month-delay | OK |
| 200 | https://cdn-netpr.pl/file/attachment/630599/9d/spotlight_on_oil_and_gas_megaprojects.pdf | OK |
| 200 | https://www.equinor.com/news/20220601-production-start-up-at-hammerfest-lng | OK |
| 403/retry:403 | https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/2022-11/IFO-Group-RCFA-Report-final-redacted.pdf | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/14290131/freeport-lng-gets-ferc-permission-for-commercial-restart | OK |
| 200 | https://jpt.spe.org/the-many-growing-pains-of-shells-prelude-flng-continue | OK |
| 403/retry:403 | https://www.sec.gov/Archives/edgar/data/3570/000000357019000030/cei2018form10-k.htm | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=67264 | OK |
| 200 | https://worldoil.com/news/2025/8/13/venture-global-wins-lng-arbitration-dispute-against-shell/ | OK |
| 200 | https://www.congress.gov/crs_external_products/R/PDF/R48038/R48038.7.pdf | OK |
| 200 | https://www.energy.gov/fecm/how-obtain-authorization-import-andor-export-natural-gas-and-lng | OK |
| 200 | https://www.energy.gov/articles/us-department-energy-reverses-biden-lng-pause-restores-trump-energy-dominance-agenda | OK |
| 200 | https://www.energy.gov/articles/doe-finalizes-2024-lng-export-study-paving-way-stronger-american-energy-exports | OK |
| 200 | https://www.ogj.com/general-interest/companies/article/17279476/exxonmobil-qatar-petroleum-authorize-golden-pass-lng-exports | OK |
| 200 | https://lngprime.com/americas/golden-pass-lng-contractor-zachry-files-for-bankruptcy/112787 | OK |
| 403/retry:403 | https://investing.com/news/stock-market-news/rising-us-labor-costs-threaten-to-derail-new-lng-projects-3494251 | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://lngprime.com/lng-terminals/venture-globals-calcasieu-pass-project-gets-liquefaction-trains/7186 | OK |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=61062 | OK |
| 200 | https://globalnews.ca/news/9451427/tc-energy-raises-cost-coastal-gaslink/amp | OK |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=45397 | OK |
| 200 | https://lngprime.com/americas/freeport-lng-says-to-restart-first-train-this-week/117359/ | OK |
| 200 | https://www.ferc.gov/sites/default/files/2020-05/06-22-18-DEIS.pdf | OK |
| 200 | https://www.eia.gov/energyexplained/natural-gas/liquefied-natural-gas.php | OK |
| 403/retry:403 | https://woodfibrelng.ca/news/2025/06/03/towards-net-zero-sustainability-meets-efficiency-with-e-drive/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.offshore-technology.com/news/lng-canada-terminal-electrification/ | OK |
| 200 | https://www.gulf-times.com/article/713081/business/qatarenergy-aims-to-scale-carbon-capture-and-storage-capacity-to-11-mtpy-by-2035 | OK |
| 200 | https://igu.org/press-releases/world-lng-report-2026 | OK |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=66384 | OK |
| 200 | https://announcements.asx.com.au/asxpdf/20130221/pdf/42d50ckh1pj6n0.pdf | OK |
| 200 | https://www.bairdmaritime.com/shipping/tankers/gas/second-train-at-texas-golden-pass-lng-misses-completion-target-in-latest-project-delay | OK |
| 200 | https://gcaptain.com/13-billion-commonwealth-lng-project-gets-green-light-in-louisiana/ | OK |
| 403/retry:403 | https://www.eenews.net/articles/delfin-gives-green-light-to-offshore-lng-export-terminal-off-louisiana/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://worldoil.com/news/2026/9/29/shell-takes-fid-to-double-lng-canada-capacity-to-28-mmtpa/ | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/news/55421936/cheniere-takes-fid-on-phase-1-of-sabine-pass-lng-expansion | OK |
| 200 | https://www.financialcontent.com/article/bizwire-2026-11-10-venture-global-reports-third-quarter-2026-results | OK |
| 200 | https://finviz.com/news/411469/nextdecade-provides-third-quarter-2026-business-update | OK |
| 200 | https://www.energyconnects.com/news/gas-lng/2026/november/exxon-s-rovuma-lng-plan-wins-mozambique-government-approval/ | OK |
| 500/retry:500 | https://www.linkedin.com/newsletters/7531065859318972417/ | LinkedIn answers 500 to unsigned clients; same link as the released pages; treated as OK |

Package text links: the site URL above (not live yet) and the LinkedIn newsletter URL in the follow line (same as in the article).
