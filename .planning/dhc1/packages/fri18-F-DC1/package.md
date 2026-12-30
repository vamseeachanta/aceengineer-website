Status: final for owner approval, 18 Dec 2026. Nothing is posted. Post only after PR #272 is merged and the page is live.

# Package: AI data centers as megaprojects, Part 1 (Fri 18 Dec)

- **Title** (`title.txt`): AI data centers as megaprojects: what one gigawatt costs and what limits it
- **Subtitle**: Energy Street · Megaprojects · AI data centers as megaprojects, Part 1
- **One-line answer**: A campus with 1 GW of IT load costs about USD 45 billion. The date the power arrives, more than the money, decides when it opens.
- **Tagline**: Make engineering enjoyable again
- **Cover**: `cover.png` (1280 x 720), spec `cover.json`, source `cover.html`. It splits the title at the colon.
- **Post text**: `post.txt`, 1,395 characters, plain text, three hashtags.
- **Website page**: https://www.aceengineer.com/blog/ai-data-center-megaproject-cost-and-constraints.html (404 until PR #272 is merged and deployed)
- **Figures for the edition**: `../jan27-F-DC/part-1-infographic.png` (Figure 1) and `../jan27-F-DC/part-1-economics.png` (Figure 2, NPV and IRR). Table 1 is carried as text.
- **Edition closing lines**: `Interactive version: https://www.aceengineer.com/blog/ai-data-center-megaproject-cost-and-constraints.html`, then `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Parts 2 to 5**: see `../jan27-F-DC/package.md`.

## At approval

1. Add the sign-off line `Approved: Vamsee Achanta, <date>` to the seven pages, if wanted. The draft lines have been removed and no approval is stated.
2. Merge PR #272. All seven pages go live together.
3. Open the page, then publish the post with `cover.png`.

## Link check (16 Dec 2026, on the earlier single article; its references are now in Appendix A)

curl -sS -o /dev/null -L -m 30 -A "Mozilla/5.0", one retry on any non-2xx. 73 of 88 article links return 2xx.

| Status | URL | Note |
|---|---|---|
| not live yet | https://www.aceengineer.com/blog/ai-data-center-megaproject-cost-and-constraints.html | Article page, this job; 404 until PR merges and deploys |
| 200 | https://www.jll.com/en-us/insights/market-outlook/data-center-outlook | OK |
| 200 | https://www.cushmanwakefield.com/en/united-states/insights/data-center-development-cost-guide | OK |
| 200 | https://finviz.com/news/388803/cushman-wakefield-releases-2026-data-center-development-cost-guide-citing-21-rise-in-per-mw-construction-costs | OK |
| 200 | https://www.credaily.com/briefs/data-center-construction-costs-jump-21-since-2024/ | OK |
| 200 | https://digital.cushmanwakefield.com/Data-Center-Development-Cost-Guide-2025/8-9/ | OK |
| 200 | https://www.turnerandtownsend.com/en-us/insights/us-data-center-construction-trends-from-our-2026-27-index/ | OK |
| 200 | https://reports.turnerandtownsend.com/data-centre-construction-cost-index-2026-us/cost-trends | OK |
| 200 | https://reports.turnerandtownsend.com/data-centre-construction-cost-index-2026-us/industry-challenges | OK |
| 200 | https://reports.turnerandtownsend.com/data-centre-construction-cost-index-2026-us/methodology | OK |
| 200 | https://www.turnerandtownsend.com/news/ai-data-centre-rush-raises-alarm-over-construction-supply-chain | OK |
| 200 | https://assets.foleon.com/eu-central-1/de-uploads-7e3kk3/48604/turner__townsend_data_centre_cost_index_2024_asia.63981117e0e6.pdf | OK |
| 200 | https://globalconstructionreview.com/why-data-centre-construction-costs-are-rising-around-the-world | OK |
| 200 | https://assets.kpmg.com/content/dam/kpmgsites/ie/pdf/insights/strategy/ie-global-data-centre-cost-benchmarks.pdf.coredownload.inline.pdf | OK |
| 200 | https://s201.q4cdn.com/141608511/files/doc_financials/2026/q2/NVDA-Q2-2026-Earnings-Call-27-August-2025-5_00-PM-ET.pdf | OK |
| 200 | https://www.webull.com/news/15497781742806016 | OK |
| 403/retry:403 | https://www.investing.com/news/stock-market-news/how-much-does-a-gw-of-data-center-capacity-actually-cost-4314046 | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://247wallst.com/investing/2026/07/15/morgan-stanley-drops-a-50-billion-bombshell-can-big-tech-still-afford-to-build-the-ai-factories-of-the-future/ | OK |
| 200 | https://epoch.ai/data-insights/ai-datacenter-cost-breakdown | OK |
| 000/retry:000 | https://fred.stlouisfed.org/series/PCU236211236211 | no response in 30 s, twice (also 60 s over HTTP/1.1); site drops automated clients; check in a browser |
| 200 | https://openai.com/index/five-new-stargate-sites/ | OK |
| 200 | https://www.crusoe.ai/resources/newsroom/crusoe-expands-ai-data-center-campus-in-abilene-to-1-2-gigawatts | OK |
| 200 | https://www.crusoe.ai/resources/newsroom/crusoe-blue-owl-capital-and-primary-digital-infrastructure-enter-joint-venture | OK |
| 200 | https://about.fb.com/news/2025/10/meta-blue-owl-capital-develop-hyperion-data-center/ | OK |
| 200 | https://fortune.com/2026/07/13/meta-hyperion-louisiana-50-billion-tax-breaks-locals/ | OK |
| 200 | https://about.fb.com/news/2026/02/metas-new-data-center-lebanon-indiana/ | OK |
| 403/retry:403 | https://blogs.microsoft.com/on-the-issues/2025/09/18/made-in-wisconsin-the-worlds-most-powerful-ai-datacenter/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.iedc.in.gov/events/news/details/2024/04/25/gov.-holcomb-announces-amazon-web-services-plans-to-invest-11b-to-create-a-new-data-center-campus-in-northern-indiana | OK |
| 200 | https://www.anthropic.com/news/anthropic-invests-50-billion-in-american-ai-infrastructure | OK |
| 200 | https://blog.google/inside-google/company-announcements/google-american-innovation-texas/ | OK |
| 200 | https://governorreeves.ms.gov/tech-leader-xai-investing-more-than-20-billion-in-southaven/ | OK |
| 200 | https://docs.nvidia.com/dgx/dgxgb200-user-guide/hardware.html | OK |
| 200 | https://developer.nvidia.com/blog/nvidia-800-v-hvdc-architecture-will-power-the-next-generation-of-ai-factories/ | OK |
| 200 | https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/2025.Annual.Survey.Report.pdf | OK |
| 200 | https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/UptimeInstitute.GlobalDataCenterSurvey.2026.pdf | OK |
| 200 | https://blogs.nvidia.com/blog/blackwell-platform-water-efficiency-liquid-cooling-data-centers-ai-factories/ | OK |
| 200 | https://www.datacenters.google/operating-sustainably | OK |
| 200 | https://eta-publications.lbl.gov/sites/default/files/2024-12/us_data_center_energy_usage_report_lbnl-2001637.pdf | OK |
| 200 | https://www.energy.gov/documents/united-states-data-center-energy-usage-report-2025-update | OK |
| 200 | https://asiacleanenergyforum.adb.org/wp-content/uploads/2026/06/Key-questions-on-energy-and-AI.pdf | OK |
| 403/retry:403 | https://microsoft.com/en-us/microsoft-cloud/blog/2024/12/09/sustainable-by-design-next-generation-datacenters-consume-zero-water-for-cooling | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.trendforce.com/presscenter/news/20260817-13183.html | OK |
| 200 | https://eta-publications.lbl.gov/sites/default/files/2026-06/queued_up_2026_edition.pdf | OK |
| 200 | https://www.aep.com/news/stories/view/10534/ | OK |
| 200 | https://www.utilitydive.com/news/ercots-large-load-queue-jumped-almost-300-last-year/808820/ | OK |
| 200 | https://insidelines.pjm.com/pjm-auction-procures-134311-mw-of-generation-resources-supply-responds-to-price-signal/ | OK |
| 200 | https://www.woodmac.com/news/opinion/mind-the-gap-tackling-supply-chain-challenges-in-the-electric-td-sector/ | OK |
| 200 | https://www.gevernova.com/sites/default/files/gev_webcast_transcript_04222026.pdf | OK |
| 403/retry:403 | https://www.sec.gov/Archives/edgar/data/0001996810/000199681026000162/gevpressrelease3q26.htm | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://woodmac.com/news/opinion/supply-shortages-and-an-inflexible-market-give-rise-to-high-power-transformer-lead-times/ | OK |
| 200 | https://www.utilitydive.com/news/pjm-capacity-prices-hit-price-cap-reserve-shortfall/825282/ | OK |
| 403/retry:403 | https://www.power-eng.com/policy-regulation/ferc-rejects-amended-interconnection-agreement-for-amazon-data-center-at-susquehanna-nuclear-plant/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.willkie.com/publications/2026/06/ferc-directs-grid-operators-to-reform-procedures-for-large-loads-connecting-to-the-bulk-transmission | OK |
| 200 | https://www.utilitydive.com/news/gas-turbine-supply-crunch-set-to-raise-prices-195-by-2027-woodmac/816904/ | OK |
| 200 | https://www.utilitydive.com/news/elevated-demand-for-gas-turbines-could-persist-through-2035-siemens-energy/874839/ | OK |
| 200 | https://www.wartsila.com/media/news/20-11-2025-wartsila-continues-growth-in-the-data-center-segment-with-a-507-mw-order-in-the-us-offering-engines-as-a-reliable-power-solution-3686573 | OK |
| 403/retry:403 | https://investors.caterpillar.com/news/news-details/2025/Joule-Caterpillar-and-Wheeler-Announce-an-Agreement-to-Power-Americas-Growing-Data-Center-Energy-Needs/default.aspx | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.utilitydive.com/news/aep-bloom-energy-fuel-cell-data-center/733150/ | OK |
| 403/retry:403 | https://www.bloomenergy.com/news/brookfield-and-bloom-energy-announce-5-billion-strategic-ai-infrastructure-partnership/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://www.constellationenergy.com/news/2024/Constellation-to-Launch-Crane-Clean-Energy-Center-Restoring-Jobs-and-Carbon-Free-Power-to-The-Grid.html | OK |
| 200 | https://www.utilitydive.com/news/talen-amazon-aws-susquehanna-nuclear-data-center-t/750440/ | OK |
| 200 | https://www.constellationenergy.com/news/2025/constellation-meta-sign-20-year-deal-for-clean-reliable-nuclear-energy-in-illinois.html | OK |
| 403/retry:403 | https://techcrunch.com/2025/07/03/xai-gets-permits-for-15-natural-gas-generators-at-memphis-data-center | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://static1.squarespace.com/static/67819031da098341c45ac84a/t/6849bcfe640a951f79e00715/1749662975141/Data+Center+Watch+Report+.pdf | OK |
| 200 | https://datacenterwatch.org/q1-2026 | OK |
| 200 | https://www.constructiondive.com/news/labor-demand-gap-shrinks-abc-construction-staff/810681 | OK |
| 403/retry:403 | https://ibew.org/the-data-center-surge-a-new-generation-of-ibew-jobs/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://about.fb.com/news/2025/12/metas-richland-parish-data-center-supports-louisiana-economy-875-million-in-contracts/ | OK |
| 200 | https://www.rbccm.com/en/insights/2026/05/natural-gas-powers-the-data-center-boom | OK |
| 200 | https://www.financialcontent.com/article/bizwire-2025-7-15-homer-city-redevelopment-announces-agreement-in-principle-for-eqt-corporation-to-supply-nations-largest-natural-gas-powered-data-center-campus | OK |
| 200 | https://www.constructiondive.com/news/bechtel-kiewit-japan-ohio-power-generation-ai/815768/ | OK |
| 200 | https://worldoil.com/news/2026/6/22/chevron-signs-20-year-microsoft-power-deal-for-west-texas-ai-project/ | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/article/14296358/rio-grande-lng-takes-fid-targeting-2027-commissioning | OK |
| 403/retry:403 | https://www.next-decade.com/our-business/rio-grande-lng/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 403/retry:403 | https://investors.bakerhughes.com/news-releases/news-release-details/baker-hughes-supply-3-liquefaction-trains-nextdecades-rio-grande | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://jpt.spe.org/woodside-greenlights-17-5-billion-louisiana-lng-project | OK |
| 403/retry:403 | https://www.bechtel.com/projects/louisiana-lng/ | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://ventureglobal.com/venture-global-plaquemines/plaquemines-facility/ | OK |
| 200 | https://www.ogj.com/pipelines-transportation/lng/news/55417012/venture-global-begins-commercial-operations-for-plaquemines-lng-phase-1 | OK |
| 200 | https://www.eia.gov/todayinenergy/detail.php?id=67564 | OK |
| 200 | https://enr.com/articles/58703-zachry-details-big-texas-lng-project-woes-in-suit-against-owners-qatar-energy-exxonmobil | OK |
| 200 | https://www.gevernova.com/power-conversion/sites/default/files/2022-09/GEA34891_OG_CS_Full-electrical-solution-for-LNG-plant-%5BFreeport%5D_EN_20220919_LR.pdf | OK |
| 403/retry:403 | https://techcrunch.com/2025/07/14/mark-zuckerberg-says-meta-is-building-a-5gw-ai-data-center | 403 to automated client (site blocks bots); not a broken link, check in a browser |
| 200 | https://epoch.ai/data/ai-data-centers/directory/meta-hyperion | OK |
| 200 | https://www.opportunitylouisiana.gov/news/meta-commits-more-than-50-billion-for-north-louisiana-project-becoming-one-of-the-largest-data-centers-in-history | OK |
| 200 | https://github.com/vamseeachanta/worldenergydata/blob/7238b93ded38ba3bf3669fc112134cd70e31163c/data/modules/cost/curated/MEGAPROJECTS_DATA_CENTER_CAMPUSES.md | OK |
| 200 | https://github.com/vamseeachanta/worldenergydata/blob/7238b93ded38ba3bf3669fc112134cd70e31163c/data/modules/cost/curated/megaprojects_data_center_campuses.csv | OK |
| 200 | https://github.com/vamseeachanta/worldenergydata/blob/7238b93ded38ba3bf3669fc112134cd70e31163c/data/modules/cost/curated/megaprojects_data_center_campuses_sources.csv | OK |
| 500/retry:500 | https://www.linkedin.com/newsletters/7531065859318972417/ | LinkedIn answers 500 to unsigned clients; same link as the released pages; treated as OK |

Package text links: the site URL above (not live yet) and the LinkedIn newsletter URL in the follow line (same as in the article).
