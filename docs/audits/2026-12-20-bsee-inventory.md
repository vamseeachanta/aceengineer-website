# Draft correction to the Energy Street platform inventory

The [20 December 2026 BSEE inventory](https://www.data.bsee.gov/Platform/PlatformStructures/Default.aspx) counts 1,285 standing structures in US federal waters of the Gulf of Mexico. The [draft patch](2026-12-20-bsee-inventory.patch) updates the article and adds a dated CSV comparing both extracts. The October map and its download remain a historical record.

| Standing structures | 29 October 2026 | 20 December 2026 | Change |
| --- | ---: | ---: | ---: |
| All | 1,301 | 1,285 | −16 |
| Fixed jackets | 980 | 968 | −12 |
| Installed before 1993 | 849 | 837 | −12 |
| Installed before 2005 | 1,124 | 1,109 | −15 |

A blank `REMOVAL_DATE` means standing. Fixed jackets have `STRUC_TYPE_CODE` equal to `FIXED`. Each year cutoff uses `INSTALL_DATE` strictly before 1 January of that year. The categories overlap. The register still has 7,091 structures and the median installation year for standing structures remains 1983.

## Where the figures appear

The search of [website main](https://github.com/vamseeachanta/aceengineer-website/tree/4bb065f1b7c84ce78b3cd12e5f7b4f28ba84a848) covered formatted and unformatted counts, references to the register, links to Figure 4 and data behind the charts. No open website PR covered this correction.

| Live location | Finding and draft treatment |
| --- | --- |
| [Energy Street, issue 2](https://www.aceengineer.com/newsletter/issue-002-energy-street/) | In [the article source](../../content/newsletter/issue-002-energy-street/index.html), update the introduction, dataset paragraph, Figure 4 caption, conclusion, reproduction prompt and data note. Figure 4a compares the extracts. Figure 4b dates both interactive views to October. |
| [Figure 4 CSV](https://www.aceengineer.com/assets/data/newsletter/issue-002/energy-fig4-platforms-standing.csv) | The [published rows](../../assets/data/newsletter/issue-002/energy-fig4-platforms-standing.csv), embedded map (`PTS`) and installation-year series (`YEARS`) reproduce October. Retain them together. Add `energy-fig4-inventory.csv` alongside the original for the two sets of counts. |
| [Full site text](https://www.aceengineer.com/llms-full.txt) | The build reproduces the article here. Rebuilding carries the same correction through. |

The newsletter index, feed, anode design article and article on checking engineering work with AI link to the study without repeating the inventory. No separate blog post or other data file states these counts.

## Evidence

The [October CSV fingerprint](https://github.com/vamseeachanta/digitalmodel/blob/1006f2d4f65668cbf941a1173f2fe71243d46272/examples/report-evals/issue-002-cp-anode-editions/results.json) matches the published rows. The October retrieval was 29 October 2026 at 10:17 UTC. [Digitalmodel #5518's comparison](https://github.com/vamseeachanta/digitalmodel/blob/1006f2d4f65668cbf941a1173f2fe71243d46272/docs/domains/sensitivity-index.md#which-inventory-applies) records the [BSEE ZIP](https://www.data.bsee.gov/Platform/Files/PlatStrucRawData.zip) retrieved on 20 December 2026 US Central time (21 December at 01:08 UTC), SHA-256 `fb028e46091f431584d6ccbd45d51e3898b53ab35020ae707870ea08e9965eed`. BSEE replaces the ZIP.

The comparison matches 16 October records to December rows with removal dates. The group includes ten fixed jackets and two caissons installed before 1993, two fixed jackets and one caisson installed in 1993–2004, and one caisson installed in 2005. Together they explain all four changes. Fourteen removal dates precede the October extract and two fall in November. When BSEE entered each date is not established.

The December ZIP was unavailable for a fresh row-level check. One unmatched 1971 fixed structure on each side cancels in the totals. Its identity is not established. The counts alone cannot identify the December map points.

## Checking the draft

The patch includes a Python test that recounts the October CSV, subtracts the removals by type and installation year, and checks the comparison table and download. It also compares the archived map points and year groups with the October rows. The patch can be checked without changing the site with `git apply --check docs/audits/2026-12-20-bsee-inventory.patch`.
