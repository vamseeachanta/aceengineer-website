# `marine_incident_query`

`marine_incident_query` counts reported marine occurrences (casualties and incidents) by year and incident type. The UK Marine Accident Investigation Branch (MAIB) snapshot holds 9,042 occurrences from January 2020 through May 2026. The [MAIB Annual Report 2025](https://assets.publishing.service.gov.uk/media/6abbc106386b60b8c599e9b7/2026-MAIBAnnualReport2025.pdf) gives 14 May 2026 as the reporting cutoff. The 2026 count covers a partial year. Snapshot counts by occurrence year can differ from MAIB’s published annual totals. Rates require fleet size or exposure data, which the snapshot lacks.

Use `source: "maib"` and inclusive whole years `start_year` and `end_year` from 2020 through 2026 in ascending or equal order. The server also reads plain numeric year text. The optional `vessel_type` and `incident_type` take exact codes from the schema. The tool refuses unknown fields, other sources, `region` and `incident_type: "man_overboard"`. MAIB supplies a coastal state and groups accidents to people without identifying people overboard separately. Each supported query lists every requested year, including years with zero matches.

The [MAIB data guide](https://maps.dft.gov.uk/maib-data-portal/pbix-how-to/How_To_Use_MAIB_Data.pdf) explains month rounding and near misses on pages 1 and 3. Each record’s `date` gives the occurrence month as `YYYY-MM-01`. The event day is unknown. The tool lists up to 50 matches, newest month first, then source ID descending. Within a month the IDs determine which records appear, regardless of the order of events. The counts include all matches.

Collision counts include near misses and contact with objects. The snapshot lacks the severity field needed to separate near misses. The mapping from MAIB incident and vessel classes is approximate. The first vessel listed determines `vessel_type`. Use `offshore_incident_statistics` for offshore facility incidents.

The tool ports `worldenergydata.marine_safety.incident_query_mcp.mcp_tool` and reads an unchanged, gzipped copy of `data/modules/marine_safety/mcp/marine_incident_snapshot.csv`, retrieved 19 Dec 2026. It checks both SHA-256 digests on load, gives the snapshot age in each answer and includes the Open Government Licence v3.0 attribution on each record.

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
  "records_order": "newest month first, then source ID descending, at most 50",
  "data_kind": "live",
  "notes": [
    "Incident, vessel and region codes are normalised from the source classification by cross_database; the mapping is approximate.",
    "Rows read from the source file: 9063; not parsed: 0; without a readable date (left out of the snapshot): 0.",
    "MAIB states that the file covers occurrences reported from 2020-01-01 to 2026-05-14; a year that is not over on the last date is part of a year.",
    "Occurrences dated before 2020-01-01 (left out): 21.",
    "machinery_failure includes MAIB 'Damage / Loss Of Equipment' (such as a parted mooring line) and loss of propulsion, steering or electrical power. personnel_injury is MAIB 'Accident to person(s)', which does not separate people overboard. collision includes contact with an object.",
    "vessel_type is that of the first vessel listed for the occurrence. region is empty: MAIB gives a coastal state, not a sea region.",
    "Reported marine occurrences (casualties and incidents) are counted together. The snapshot lacks severity, so collision counts include near misses and contact with objects.",
    "MAIB rounds each occurrence date down to the first day of the month. The event day and order within a month are unknown."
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
    "worldenergydata_commit": "60f501b474638dccb334360cf206341cde9751bd"
  }
}
```

Warning: All 314 matches are counted. Only 50 are listed, newest month first, then source ID descending.

Warning: These are counts of reported occurrences, not rates: no fleet size or exposure is on file. Reporting practice and the source classification change over time.
