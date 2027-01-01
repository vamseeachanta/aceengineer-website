# `offshore_operator_production`

The tool ranks listed offshore operators by total production and gives each operator’s share of the calculated region total. Volumes are assigned to the named operator before equity division. Parent companies are kept separate from their subsidiaries.

Supply one `region` and an integer `year` from 2019 through 2025. Optionally supply a listed `operator` name (up to 120 characters, ignoring case and surrounding spaces) and an integer `top_n` from 1 through 25. Filtering preserves the original rank. An unknown name returns suggestions without production figures.

## How to read the figures

- **US Gulf** covers federal OCS waters. BSEE publishes oil and gas volumes. For both operator and regional totals, worldenergydata assumes 6 Mcf of gas per boe. The calculated boe totals, ranks and shares depend on that assumption. BSEE’s own conversion varies by year.
- **Norway** uses Sodir’s net saleable volumes. The table assigns each field’s full year of production to the operator on 31 December, including production before a takeover. This measures full-field production before equity division.
- **Brazil** uses the operator of each well in each month from ANP records for 2019–2023. For 2024–2025 the table matches annual field production to the December 2023 well file, using the ANP register for missing fields. A transfer can cause misattribution.

Brazil and Norway use 1,000 m³ of gas per m³ of oil equivalent. The tool keeps regions separate. Each operator row includes liquids (kb/d), gas (MMcf/d), gas equivalent and total (kboe/d), rank, share, months covered, file, locator and source note. Shares use the region total even when the listed operators and remaining operators sum to a different amount.

The SHA-256-pinned table comes from `worldenergydata.offshore_value_chain.production.load_operated`. The release checks for reuse of the ANP and Norwegian data remain open.

## Example

Prompt:

> Which 2 operators produced the most offshore in Brazil in 2025, and what share of the region did each have?

Arguments:

```json
{
  "region": "Brazil",
  "year": 2025,
  "top_n": 2
}
```

Result:

```json
{
  "region": "Brazil",
  "year": 2025,
  "basis": "operated: full volumes by operator before equity division, without grouping by parent company",
  "boe_rule": "1 thousand m3 = 6.28981 boe",
  "operators": [
    {
      "operator": "Petrobras",
      "rank": 1,
      "share_of_region_pct": 92.2,
      "liquids_kbd": 3347.831,
      "gas_mmcfd": 5284.5,
      "gas_kboed": 941.215,
      "total_kboed": 4289.046,
      "months_covered": 12,
      "source_url": "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/arquivos-fase-de-desenvolvimento-e-producao/arquivos-producao-de-petroleo-e-gas-natural-nacional/pm/producao-mar-2025.csv",
      "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)",
      "note": "Yearly sum of ANP offshore (MAR) field-level file (m3 oil+condensate, thousand m3 gas). The file has no operator column: operator per field taken from the Dec 2023 per-well file (same field), or the ANP field register (current operator at 2026-12-18) for fields absent there; a field that changed operator during 2024-2025 would be misattributed (comparison Dec 2023 vs register showed no such change except renames and field ALBACORA, <0.1 percent). 1 m3 oil = 6.28981 bbl; 1000 m3 gas = 1 m3 oe."
    },
    {
      "operator": "PRIO Tigris",
      "rank": 2,
      "share_of_region_pct": 1.7,
      "liquids_kbd": 78.536,
      "gas_mmcfd": 5.8,
      "gas_kboed": 1.033,
      "total_kboed": 79.57,
      "months_covered": 12,
      "source_url": "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/arquivos-fase-de-desenvolvimento-e-producao/arquivos-producao-de-petroleo-e-gas-natural-nacional/pm/producao-mar-2025.csv",
      "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)",
      "note": "Yearly sum of ANP offshore (MAR) field-level file (m3 oil+condensate, thousand m3 gas). The file has no operator column: operator per field taken from the Dec 2023 per-well file (same field), or the ANP field register (current operator at 2026-12-18) for fields absent there; a field that changed operator during 2024-2025 would be misattributed (comparison Dec 2023 vs register showed no such change except renames and field ALBACORA, <0.1 percent). 1 m3 oil = 6.28981 bbl; 1000 m3 gas = 1 m3 oe."
    }
  ],
  "n_operators_listed": 10,
  "all_other_operators": {
    "liquids_kbd": 23.067,
    "gas_mmcfd": 17,
    "gas_kboed": 3.032,
    "total_kboed": 26.099,
    "months_covered": 12,
    "source_url": "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/arquivos-fase-de-desenvolvimento-e-producao/arquivos-producao-de-petroleo-e-gas-natural-nacional/pm/producao-mar-2025.csv",
    "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)",
    "note": "Sum of all operators not listed (6). Listed + all other = 1.0000 (liquids) of the TOTAL row. Yearly sum of ANP offshore (MAR) field-level file (m3 oil+condensate, thousand m3 gas). The file has no operator column: operator per field taken from the Dec 2023 per-well file (same field), or the ANP field register (current operator at 2026-12-18) for fields absent there; a field that changed operator during 2024-2025 would be misattributed (comparison Dec 2023 vs register showed no such change except renames and field ALBACORA, <0.1 percent). 1 m3 oil = 6.28981 bbl; 1000 m3 gas = 1 m3 oe."
  },
  "region_total": {
    "liquids_kbd": 3680.624,
    "gas_mmcfd": 5466.2,
    "gas_kboed": 973.568,
    "total_kboed": 4654.191,
    "months_covered": 12,
    "source_url": "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/arquivos-fase-de-desenvolvimento-e-producao/arquivos-producao-de-petroleo-e-gas-natural-nacional/pm/producao-mar-2025.csv",
    "source_locator": "Yearly offshore (MAR) file, all fields, 12 months summed"
  },
  "region_total_note": "ANP published offshore (Mar) yearly total, summed from the field-level file (m3 x 6.28981 for liquids). Checked: sum of operator rows from the per-well/field method is 1.0000 of this total for liquids and 1.0000 for gas. Environment = Mar only (land excluded); pre-salt included.",
  "source": {
    "publisher": "Agencia Nacional do Petroleo, Gas Natural e Biocombustiveis (ANP), open data on gov.br",
    "terms": "ANP open data; licence not recorded in worldenergydata (to confirm before release)",
    "retrieved": "2026-12-18",
    "table": "worldenergydata data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv at 2d9a2c7ffd86",
    "csv_sha256": "4712850faa901518e18744eca90bf5a7f1005af1278d5ac08e6af37229b93a21"
  }
}
```

Warning: Brazil operators are matched per field using the December 2023 ANP well file and, for missing fields, the ANP register. A transfer can assign production to the wrong operator.

Warning: Reuse terms for Brazil: ANP open data; licence not recorded in worldenergydata (to confirm before release).

## Continual improvement

Recheck conversion assumptions and operator transfers whenever the source table is refreshed.
