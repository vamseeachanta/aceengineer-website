# `offshore_operator_production`

The tool ranks offshore operators in the US Gulf or Norway by total production and gives each operator’s share of the calculated region total. It assigns volumes to the named operator before equity division and keeps subsidiaries separate from their parents.

Supply one `region` and an integer `year` from 2019 through 2025. Optionally supply a listed `operator` name (up to 120 characters, ignoring case and surrounding spaces) and an integer `top_n` from 1 through 25. Filtering preserves the original rank. An unknown name returns suggestions without production figures.

## How to read the figures

- **US Gulf** covers federal OCS waters. BSEE publishes oil and gas volumes in its [operator rank files](https://www.data.bsee.gov/Production/Files/Rank%20File%20Oil%202025.pdf) and [annual summary](https://www.data.bsee.gov/Production/Files/Annual%20Production%202005%20-%20Present.pdf). For operator and regional totals, worldenergydata assumes 6 Mcf of gas per boe. The calculated totals, ranks and shares depend on that assumption. [BSEE’s own conversion varies by year](https://www.bsee.gov/sites/bsee.gov/files/2024-09/Performance%20Data%20Table%20CY%202023.pdf).
- **Norway** uses net saleable volumes from [Sodir FactPages](https://factpages.sodir.no/en). Each field’s full year goes to the operator on 31 December, including production before a takeover. If no operator is listed on that date, the table uses the last operator that year, as for GYDA in 2020 and VALE in 2023. For Troldhaugen, which has no field operator history, the source uses the discovery operator. The gas conversion is 1,000 standard m³ of gas per standard m³ of oil equivalent. [Norsk Petroleum’s annual table](https://www.norskpetroleum.no/en/facts/historical-production/) supplies the regional figures.

Each row includes liquids (kb/d), gas (MMcf/d), gas equivalent and total (kboe/d), rank, share, months covered, file, locator and source note. Shares use the calculated regional total even when the sum of the operator rows differs. The tool keeps regions separate because the gas conversions differ.

## Sources and coverage

The snapshot was retrieved on 18 December 2026. The build selects US Gulf and Norway from the table read by `worldenergydata.offshore_value_chain.production.load_operated` at `2d9a2c7ffd86`. The sidecar records SHA-256 hashes for the original file and the released rows.

Norwegian figures contain data distributed by the Norwegian Offshore Directorate under the [Norwegian Licence for Open Government Data](https://data.norge.no/nlod/en/2.0). Keep the date, attribution and source links with the figures as [Norsk Petroleum requests](https://www.norskpetroleum.no/en/use-of-content/).

### Why Brazil is unavailable

The tool refuses Brazil for every year, including the 2025 top two requested in #921. The source table credits PRIO Tigris with production before it operated Peregrino. [ANP’s August 2024 bulletin, page 26](https://www.gov.br/anp/pt-br/centrais-de-conteudo/publicacoes/boletins-anp/arquivos-bmppgn/2024/agosto.pdf#page=26), in its table of the 20 fields with the most flaring (“Os 20 campos com maior queima neste mês”), gives the Peregrino row as “Peregrino, Campos, Mar, EQUINOR BRASIL”. [Equinor transferred operations to PRIO](https://www.equinor.com/news/20251111-transfers-operatorship-of-peregrino-to-prio) on 11 November 2025. The 2023–2025 rankings need to be rebuilt from historical operator records, splitting production at the handover. Rounded equity figures cannot establish that split.

Permission to redistribute the transformed operator table also remains unconfirmed. ANP’s [well production](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/producao-de-petroleo-e-gas-natural-por-poco) and [development and production](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/fase-de-desenvolvimento-e-producao) pages display a Creative Commons Attribution-NoDerivatives 3.0 Unported notice.

## Example

> Which 2 operators produced the most offshore in the US Gulf in 2025, and what share of the region did each have?

Arguments:

```json
{
  "region": "US Gulf",
  "year": 2025,
  "top_n": 2
}
```

Result:

```json
{
  "region": "US Gulf",
  "year": 2025,
  "basis": "operated: full volumes by operator before equity division, without grouping by parent company",
  "boe_rule": "6 thousand cubic feet = 1 boe",
  "operators": [
    {
      "operator": "Shell Offshore Inc.",
      "rank": 1,
      "share_of_region_pct": 26.7,
      "liquids_kbd": 519.291,
      "gas_mmcfd": 555.2,
      "gas_kboed": 92.535,
      "total_kboed": 611.826,
      "months_covered": 12,
      "source_url": "https://www.data.bsee.gov/Production/Files/Rank%20File%20Oil%202025.pdf",
      "source_locator": "Rank file, operator row 00689",
      "note": "Operator entity as listed by BSEE (operator code 00689), not grouped by parent. Calendar year; Gulf OCS federal waters only. Liquids = crude oil + condensate (bbl). Gas = gas-well gas + casinghead gas (gross MCF produced, wet). 6 mcf = 1 boe."
    },
    {
      "operator": "BP Exploration & Production Inc.",
      "rank": 2,
      "share_of_region_pct": 19.3,
      "liquids_kbd": 396.757,
      "gas_mmcfd": 267.8,
      "gas_kboed": 44.637,
      "total_kboed": 441.394,
      "months_covered": 12,
      "source_url": "https://www.data.bsee.gov/Production/Files/Rank%20File%20Oil%202025.pdf",
      "source_locator": "Rank file, operator row 02481",
      "note": "Operator entity as listed by BSEE (operator code 02481), not grouped by parent. Calendar year; Gulf OCS federal waters only. Liquids = crude oil + condensate (bbl). Gas = gas-well gas + casinghead gas (gross MCF produced, wet). 6 mcf = 1 boe."
    }
  ],
  "n_operators_listed": 19,
  "all_other_operators": {
    "note": "Sum of the remaining operator rows in the rank file. Listed + all other equals the rank-file sum, which differs from the published TOTAL row by oil +378226 bbl, gas +2274305 MCF (rank file pulled 16-DEC-2026, summary dated 01-DEC-2026).",
    "liquids_kbd": 77.811,
    "gas_mmcfd": 176.9,
    "gas_kboed": 29.489,
    "total_kboed": 107.3,
    "months_covered": 12,
    "source_url": "https://www.data.bsee.gov/Production/Files/Rank%20File%20Oil%202025.pdf",
    "source_locator": "Rank file, all operator rows not listed (29 operators)"
  },
  "region_total": {
    "liquids_kbd": 1946.864,
    "gas_mmcfd": 2072.7,
    "gas_kboed": 345.454,
    "total_kboed": 2292.318,
    "months_covered": 12,
    "source_url": "https://www.data.bsee.gov/Production/Files/Annual%20Production%202005%20-%20Present.pdf",
    "source_locator": "Annual Summary of Production for Entire Region, row 2025"
  },
  "region_total_note": "Published BSEE region total (TOTAL OIL = crude+condensate; TOTAL GAS = gas + casinghead). Checked: the sum of all operators in the Rank File Oil file differs by +0.053% (oil) and +0.301% (gas).",
  "source": {
    "publisher": "Bureau of Safety and Environmental Enforcement (BSEE)",
    "terms": "US federal government work",
    "retrieved": "2026-12-18",
    "table": "worldenergydata data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv at 2d9a2c7ffd86",
    "csv_sha256": "e61446896cb02fa2052a8f33d1be6e777fff35f0d2194cb8973026b05f8dec0c"
  }
}
```

Warning: The listed operators plus all other operators give 2294.392 kboe/d; the calculated region total is 2292.318 kboe/d. Shares use the region total.

## Continual improvement

Recheck conversion assumptions, reuse terms and operator transfers whenever the source table is refreshed.
