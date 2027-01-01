# `marine_incident_query`

`marine_incident_query` counts reported marine occurrences per year and incident type for one investigating authority, and lists up to 50 matching records, latest month first. The first release holds the UK Marine Accident Investigation Branch (MAIB) occurrence data, 9,042 occurrences reported from 1 Jan 2020 to 14 May 2026, retrieved 19 Dec 2026. MAIB occurrences are marine casualties and marine incidents together, and the snapshot holds no severity field to separate them; a collision count can include near misses, which MAIB codes as collision with severity Marine Incident ([How to use MAIB data](https://maps.dft.gov.uk/maib-data-portal/pbix-how-to/How_To_Use_MAIB_Data.pdf)). MAIB rounds each occurrence date down to the first of its month, so record dates run from 2020-01-01 to 2026-05-01 and mean a month, not a day. Records are sorted by month, latest first, then by source id, which does not give the order within a month. Supply `source`, `start_year` and `end_year`; `vessel_type` and `incident_type` narrow the count. Every year of the range is listed, with zero where nothing matches. The data are an unchanged, gzipped copy of the worldenergydata snapshot `data/modules/marine_safety/mcp/marine_incident_snapshot.csv`, pinned by sha256; the tool is a port of `worldenergydata.marine_safety.incident_query_mcp.mcp_tool`. Incident and vessel codes are mapped from the MAIB classification, and the mapping is approximate; `vessel_type` is that of the first vessel listed. MAIB gives a coastal state, not a sea region, so `region` is refused for `maib`. MAIB 'Accident to person(s)' does not separate people overboard, so `incident_type` `man_overboard` is refused for `maib` rather than answered with a zero count. `ntsb`, `uscg` and `tsb` are refused until each has a real snapshot. A year outside the snapshot and an end before the start are refused. The last year held, 2026, is a part year: reports to 14 May 2026, latest record month May 2026. These are counts, not rates: no fleet size or exposure is on file. Offshore facility incidents are in `offshore_incident_statistics`. Every record carries the Open Government Licence v3.0 attribution, and every answer states the snapshot age.

Prompt:

> How many groundings did the MAIB record in 2021 and 2022?

Arguments:

```json
{
  "source": "maib",
  "start_year": 2021,
  "end_year": 2022,
  "incident_type": "grounding"
}
```

Result:

```json
{
  "query": {
    "source": "maib",
    "start_year": 2021,
    "end_year": 2022,
    "incident_type": "grounding"
  },
  "count_unit": "reported occurrences",
  "occurrence_count": 314,
  "date_precision": "month: each date is the first of the month of the occurrence (MAIB rounds dates down)",
  "count_by_year": [
    {
      "year": 2021,
      "count": 190
    },
    {
      "year": 2022,
      "count": 124
    }
  ],
  "count_by_year_and_type": [
    {
      "year": 2021,
      "incident_type": "grounding",
      "count": 190
    },
    {
      "year": 2022,
      "incident_type": "grounding",
      "count": 124
    }
  ],
  "records": [
    {
      "source_id": "ed59ed36-0476-ed11-81ac-0022481b50d1",
      "date": "2022-12-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "cc81d3e6-9186-ed11-81ad-0022481b5519",
      "date": "2022-12-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "a2d5a7c0-1e81-ed11-81ad-0022481b5e4e",
      "date": "2022-12-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "868925a8-927c-ed11-81ad-0022481b5e4e",
      "date": "2022-12-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "3ed1c30a-8c74-ed11-81ac-0022481b5519",
      "date": "2022-12-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "cf275eda-4167-ed11-9561-0022481b50d1",
      "date": "2022-11-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "c8130215-216f-ed11-81ac-0022481b5fc8",
      "date": "2022-11-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "b061b250-2164-ed11-9561-0022481b5ab5",
      "date": "2022-11-01",
      "vessel_type": "passenger",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "a5739293-dd61-ed11-9562-0022481b5fc8",
      "date": "2022-11-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "a33ed581-3e5f-ed11-9562-0022481b5e4e",
      "date": "2022-11-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "787af3e3-e16c-ed11-81ac-0022481b5ab5",
      "date": "2022-11-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "6c696fc4-7b71-ed11-81ac-0022481b5e4e",
      "date": "2022-11-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "64715eb9-476a-ed11-81ac-0022481b5e4e",
      "date": "2022-11-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "5e16988a-8f69-ed11-81ac-0022481b5519",
      "date": "2022-11-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "f71d2eea-d44b-ed11-bba1-0022481b5519",
      "date": "2022-10-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "99c90b8e-dc4a-ed11-bba1-0022481b5a3b",
      "date": "2022-10-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "791c5efe-7253-ed11-9562-0022481b50d1",
      "date": "2022-10-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "77f1f548-c344-ed11-bba2-0022481b5dcf",
      "date": "2022-10-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "69c44c84-4e49-ed11-bba1-0022481b5108",
      "date": "2022-10-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "25e52ac9-1143-ed11-bba2-0022481b5dcf",
      "date": "2022-10-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "21d82030-575b-ed11-9562-0022481b50d1",
      "date": "2022-10-01",
      "vessel_type": "tug",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "0c74acfd-6345-ed11-bba2-0022481b5519",
      "date": "2022-10-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "0589ad9a-ec4e-ed11-bba2-0022481b5e4e",
      "date": "2022-10-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "f11a157a-853d-ed11-bba2-0022481b5519",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "d3ae6d5d-f043-ed11-bba2-0022481b5a3b",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "cb59a75f-e134-ed11-9db1-0022481b5108",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "abaabbbd-b52d-ed11-9db1-0022481b5519",
      "date": "2022-09-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "a10f3603-cd2a-ed11-9db2-0022481b14f2",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "96f97135-c435-ed11-9db1-0022481b5dcf",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "61a44b51-e72d-ed11-9db1-0022481b5519",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "58d0da0d-b72e-ed11-9db1-0022481b50d1",
      "date": "2022-09-01",
      "vessel_type": "passenger",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "41748d42-4c2f-ed11-9db1-0022481b5ab5",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "23932fdf-f63f-ed11-bba2-0022481b5108",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "180cc7a2-c235-ed11-9db1-0022481b5dcf",
      "date": "2022-09-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "ed23cf3b-be1f-ed11-b83d-0022481b1890",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "e792ba18-4728-ed11-9db1-0022481b1890",
      "date": "2022-08-01",
      "vessel_type": "container",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "dfb7f6e8-c314-ed11-b83e-0022481b14f2",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "de062a44-8218-ed11-b83f-0022481b1aac",
      "date": "2022-08-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "c8a17b71-4825-ed11-9db2-0022481b19c1",
      "date": "2022-08-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "a9dfe895-1a25-ed11-9db2-0022481b11f3",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "9e4b5a87-cd1f-ed11-b83d-0022481b1890",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "99402de9-3a29-ed11-9db2-0022481b1aca",
      "date": "2022-08-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "966f5be7-9d2a-ed11-9db2-0022481b14f2",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "93606317-151a-ed11-b83e-0022481b1890",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "8f7cdf18-1529-ed11-9db2-0022481b1aca",
      "date": "2022-08-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "8bd81465-f31e-ed11-b83e-0022481b19c1",
      "date": "2022-08-01",
      "vessel_type": "container",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "8982fa93-cb14-ed11-b83e-0022481b14f2",
      "date": "2022-08-01",
      "vessel_type": "fishing",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "52d98e63-7a1d-ed11-b83e-0022481b14f2",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "47e1f49c-4b19-ed11-b83f-0022481b14f2",
      "date": "2022-08-01",
      "vessel_type": "general_cargo",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    },
    {
      "source_id": "2ff9369e-4f24-ed11-9db2-0022481b19c1",
      "date": "2022-08-01",
      "vessel_type": "other",
      "incident_type": "grounding",
      "region": null,
      "source_address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
      "licence": "Open Government Licence v3.0",
      "attribution": "Contains public sector information licensed under the Open Government Licence v3.0."
    }
  ],
  "records_truncated": true,
  "records_order": "latest month first, then by source id (descending) within a month, which is not chronological; at most 50",
  "data_kind": "live",
  "notes": [
    "Incident, vessel and region codes are normalised from the source classification by cross_database; the mapping is approximate.",
    "Rows read from the source file: 9063; not parsed: 0; without a readable date (left out of the snapshot): 0.",
    "MAIB states that the file covers occurrences reported from 2020-01-01 to 2026-05-14; a year that is not over on the last date is part of a year.",
    "Occurrences dated before 2020-01-01 (left out): 21.",
    "machinery_failure includes MAIB 'Damage / Loss Of Equipment' (such as a parted mooring line) and loss of propulsion, steering or electrical power. personnel_injury is MAIB 'Accident to person(s)', which does not separate people overboard. collision includes contact with an object.",
    "vessel_type is that of the first vessel listed for the occurrence. region is empty: MAIB gives a coastal state, not a sea region."
  ],
  "source": {
    "publisher": "UK Marine Accident Investigation Branch (MAIB)",
    "address": "https://maps.dft.gov.uk/maib-data-portal/csv-files/occurrences.csv",
    "retrieval_date": "2026-12-19",
    "licence": "Open Government Licence v3.0",
    "attribution": "Contains public sector information licensed under the Open Government Licence v3.0.",
    "raw_files": [
      {
        "name": "occurrences.csv",
        "role": "occurrences",
        "sha256": "029b2b655831ba33314300c0d730efc03a9731a505499f908254b5b787bd5833"
      },
      {
        "name": "vessels.csv",
        "role": "vessels",
        "sha256": "a88eaf0cf007bdd7ac9361dc505f5c22c2cbfb112f2c17227d029e702e146954"
      }
    ],
    "snapshot": "marine_incident_snapshot.csv.gz",
    "snapshot_sha256": "d817d5b8bc3653b32d5e2011d3b511fac4f8a731697ddd619374c2f6f58c3b96",
    "years_held": {
      "first_year": 2020,
      "last_year": 2026
    },
    "worldenergydata_commit": "a6f4ff07c57ea0da5d585f02ff4a0a2bb50b3739"
  }
}
```

Warning: 314 records match; records holds the first 50 in the order of records_order, which are not the newest within their month. The counts cover all of them.

Warning: MAIB occurrences are marine casualties and marine incidents together; the snapshot holds no severity field to separate them. A collision count can include near misses, which MAIB codes as collision with severity Marine Incident.

Warning: These are counts of reported occurrences, not rates: no fleet size or exposure is on file. Reporting practice and the source classification change over time.
