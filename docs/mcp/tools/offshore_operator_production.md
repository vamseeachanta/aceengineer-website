# `offshore_operator_production`

`offshore_operator_production` returns the liquids, gas and total output of each offshore operator that the regulator lists for one region and year, with its rank and its share of the published region total. Regions: `US Gulf` (BSEE rank files, federal OCS waters), `Brazil` (ANP offshore production files) and `Norway` (Sodir FactPages), 2019 to 2025. Supply `region` and `year`; `operator` (the name as the regulator lists it, case ignored) and `top_n` are optional. Each operator carries liquids (kb/d), gas (MMcf/d), gas as oil equivalent (kboe/d), total (kboe/d), rank, share of the region total, months covered and the source file and locator; the answer also gives all other operators together and the published region total. The table is a cut of the worldenergydata table `data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv` (loaded by `worldenergydata.offshore_value_chain.production.load_operated`), pinned by sha256. Volumes are operated and gross, by the entity the regulator names: not grouped by parent company and not equity share. The boe rules differ by region (BSEE 6 Mcf = 1 boe; ANP and Sodir 1,000 m3 gas = 1 m3 oe), so regions are never added together. A year outside the table and an operator that is not listed are refused; the refusal lists near matches and returns no numbers. ANP and Sodir reuse terms are not recorded in worldenergydata and are to be confirmed before release.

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
  "basis": "operated: all output of the fields each operator runs, gross, by the entity the regulator names",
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
      "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)"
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
      "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)"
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
    "source_locator": "Yearly offshore (MAR) field file, summed by field; operator per field from ANP per-well file of Dec 2023 (extracao-campo.csv register for fields absent there)"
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

Warning: Brazil operators are matched per field from the ANP well file and register, so a field that changed operator in the year may be counted to the wrong operator.

Warning: Reuse terms for Brazil: ANP open data; licence not recorded in worldenergydata (to confirm before release).
