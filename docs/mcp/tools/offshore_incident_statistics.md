# `offshore_incident_statistics`

`offshore_incident_statistics` returns published offshore incident counts by year and type. For the US outer continental shelf (`region` `us_ocs`) it gives the counts BSEE publishes on its Offshore Incident Statistics page, FY2007 to CY2025. BSEE also publishes counts outside its jurisdiction. Of the six fatalities it lists for 2019, BSEE assigns two to itself, two to the FAA and two to the USCG. The tool preserves that footnote in `note`. The categories are fatalities and injuries (people), and collisions, explosions, fires, gas releases, lifting incidents, losses of well control, musters and spills of 1 bbl or more (incidents). For UK offshore (`region` `uk`) it gives the 2016 to 2025 counts of dangerous occurrences, releases and injuries from figures 8 to 10 of the HSE Offshore Statistics and Regulatory Activity Report 2025.

Supply `region` and a `category` from that region. The inclusive `start_year` and `end_year` must be whole years in the selected table. The server also accepts those years as numeric text. Each entry in `periods` gives the `published_count`, unit, period type, dates, source address and any BSEE footnote. Every US spill period includes BSEE footnote 1, which covers oil, drilling mud and other chemicals. US periods also give the separate `workbook_recount` where available, or `null` otherwise.

The tool uses unchanged copies of the worldenergydata tables `data/modules/hse/incident_statistics/annual_counts.csv`, built by `worldenergydata.hse.incident_statistics`, and `data/modules/hse/uk_offshore/annual_counts.csv`, built by `scripts/hse/build_uk_offshore_statistics.py`.

For `us_ocs`, BSEE reports fiscal years (October to September) to FY2017, then the October to December 2017 quarter, then calendar years. Setting both years to 2017 selects FY2017 and that quarter, covering 15 months (97 + 26 = 123 lifting incidents). A range with more than one period type carries a warning that names only the period types it holds.

For `uk`, every year is a calendar year. Setting both years to 2017 selects only 1 January through 31 December 2017.

HSE figure 9 lists `releases_non_process` separately from `releases_minor`, `releases_significant` and `releases_major`. The provisional 2025 total is 17 non-process + 36 minor + 14 significant + 0 major = 67 releases. Figure 8 counts 53 of these 67 releases as dangerous occurrences under the UK reporting regulations (RIDDOR). Adding `dangerous_occurrences_hydrocarbon_releases` to the figure 9 total would count those releases twice.

The tool reports counts. Calculating rates requires the appropriate exposure data, such as work-hours or production, which these tables omit. US and UK categories are defined differently and are never added together. The tool refuses a category from the other region or an end year before the start year. For a year outside the table, the refusal gives the available range. Every UK result includes the HSE attribution under the Open Government Licence v3.0.

Prompt:

> How many lifting incidents did BSEE report on the US outer continental shelf each year from 2018 to 2024?

Arguments:

```json
{
  "region": "us_ocs",
  "category": "lifting",
  "start_year": 2018,
  "end_year": 2024
}
```

Result:

```json
{
  "region": "us_ocs",
  "category": "lifting",
  "unit": "incidents",
  "start_year": 2018,
  "end_year": 2024,
  "periods": [
    {
      "year": 2018,
      "category": "lifting",
      "published_count": 111,
      "workbook_recount": 112,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2018-01-01",
      "period_end": "2018-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/cy2018-public-release-01-17-2020.xlsx"
    },
    {
      "year": 2019,
      "category": "lifting",
      "published_count": 169,
      "workbook_recount": null,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2019-01-01",
      "period_end": "2019-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": null
    },
    {
      "year": 2020,
      "category": "lifting",
      "published_count": 274,
      "workbook_recount": 275,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2020-01-01",
      "period_end": "2020-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/cy-2020-offshore-incident-statistics-excel-spreadsheet.xlsx"
    },
    {
      "year": 2021,
      "category": "lifting",
      "published_count": 259,
      "workbook_recount": 259,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2021-01-01",
      "period_end": "2021-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/2023-03/cy-2021-excel-spreadsheet.xlsx"
    },
    {
      "year": 2022,
      "category": "lifting",
      "published_count": 333,
      "workbook_recount": 333,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2022-01-01",
      "period_end": "2022-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/2024-02/cy-2022-excel-spreadsheet.xlsx"
    },
    {
      "year": 2023,
      "category": "lifting",
      "published_count": 375,
      "workbook_recount": 375,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2023-01-01",
      "period_end": "2023-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/2024-10/cy-2023-excel-spreadsheet.xlsx"
    },
    {
      "year": 2024,
      "category": "lifting",
      "published_count": 388,
      "workbook_recount": 388,
      "unit": "incidents",
      "period_type": "calendar_year",
      "period_start": "2024-01-01",
      "period_end": "2024-12-31",
      "note": null,
      "source_url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
      "workbook_url": "https://www.bsee.gov/sites/bsee.gov/files/2026-04/cy-2024-excel-spreadsheet.xlsx"
    }
  ],
  "n_periods": 7,
  "total_count": 1909,
  "source": {
    "publisher": "Bureau of Safety and Environmental Enforcement (BSEE)",
    "title": "Offshore Incident Statistics",
    "url": "https://www.bsee.gov/stats-facts/offshore-incident-statistics",
    "terms": "US federal government work; no licence statement found on the page (opened 30 Dec 2026)",
    "retrieved": "2026-12-18",
    "csv_sha256": "b9b7e491ccc4896648862de4b5140c0b5b6818670438a90b8510cf487d8684b0"
  }
}
```

Warning: For calendar_year 2018, calendar_year 2020 the recount of BSEE's own incident workbook differs from the count BSEE publishes. published_count is the published figure; workbook_recount is shown for reference.

Warning: Reporting rules and coverage change over time, so a change between years is not by itself a change in safety performance. These are counts, not rates: no work-hours are on file.

## Continual improvement

Check reporting periods and provisional figures against each new BSEE and HSE release before refreshing the tables.
