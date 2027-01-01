# `bsee_production_lookup`

Totals include all matching OGOR-A records. A warning identifies state leases in the requested years, taken as lease numbers that begin with `S` (assumed: BSEE does not publish this prefix rule; Louisiana and Alabama records confirm S01012 and S00538). The warning and the reply's `assumptions` list both state that the rule is assumed. The field code `WILD` groups multiple locations. Use `lookup_by` set to `lease` for individual lease volumes.

`record_status` says what BSEE holds for each year: `volumes_reported`; `zero_reported`, where BSEE has monthly records and all volumes are zero (the volumes are 0); or `no_record`, where BSEE has no record of the code (the volumes are null). A warning gives the number of zero records and the retrieval date of the file. `source.zero_record_files` names the files behind `zero_reported` years. They were retrieved later than the production files.

Prompt:

> How much oil, gas and water did Green Canyon 478 (field GC478) produce in 2023 and 2024 according to BSEE?

Arguments:

```json
{
  "lookup_by": "field",
  "code": "GC478",
  "first_year": 2023,
  "last_year": 2024
}
```

Result:

```json
{
  "lookup_by": "field",
  "code": "GC478",
  "annual_production": [{"year": 2023, "oil_bbl": 11513211, "gas_mcf": 7581768, "water_bbl": 451867, "record_status": "volumes_reported", "months_covered": 12}, {"year": 2024, "oil_bbl": 10010908, "gas_mcf": 6516887, "water_bbl": 693499, "record_status": "volumes_reported", "months_covered": 12}],
  "total": {"oil_bbl": 21524119, "gas_mcf": 14098655, "water_bbl": 1145366},
  "source": {"publisher": "Bureau of Safety and Environmental Enforcement (BSEE), US Department of the Interior", "licence": "US federal government public data", "files": [{"year": 2023, "source_url": "https://www.data.bsee.gov/Production/Files/ogora2023delimit.zip", "retrieved_utc": "2026-11-25T03:52:25Z", "sha256": "2fe009536793135af0d4f3122be4485ccc24ecf25c87562d97906557673edf51"}, {"year": 2024, "source_url": "https://www.data.bsee.gov/Production/Files/ogora2024delimit.zip", "retrieved_utc": "2026-11-25T03:52:26Z", "sha256": "7aa113ca35279aa24c10972d1f682fe0f08b875b37e243dd78eefd5121ce6ef7"}]}
}
```
