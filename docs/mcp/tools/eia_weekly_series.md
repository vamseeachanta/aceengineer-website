# `eia_weekly_series`

`eia_weekly_series` returns one EIA weekly series between two dates, as EIA published it: 23 US petroleum series (crude and product stocks, refinery inputs and utilisation, crude production, imports, exports and product supplied, from 1982 or later) and 8 working gas in underground storage series (Lower 48 States, five regions, salt and nonsalt, from 2010). Supply `feed` (`petroleum_weekly` or `gas_storage_weekly`), `series` (an EIA series id of that feed) and `start_date` and `end_date` (ISO dates, inclusive, at most 530 weeks apart). It returns the EIA series name and unit, the weeks held for the series, one entry in `weeks` per week ending in the range (oldest first), the weeks without a published value, `inventory_definitions` (what each period of the returned weeks measures), and the source address, release date, retrieval time, last week on file, licence and digests. The tables are byte copies of the worldenergydata snapshot `data/modules/eia/weekly/` (EIA bulk files PET.zip released 2026-12-16 and NG.zip released 2026-12-17); the engine is `worldenergydata.eia.weekly_series.mcp_tool`. Values are not converted, smoothed or filled. A series of the other feed, a date outside the weeks held, an end before the start, a range over 530 weeks or one that holds no week ending are refused by name. The engine states the snapshot age in days from the system clock; this server reads no clock, so the answer gives the release and retrieval dates and warns when the range ends at the last week on file.

Propane (`WPRSTUS1`): EIA's series name says excluding propylene held at terminals, but EIA removed those volumes only back to the week ending 2015-01-02 ([EIA note](https://www.eia.gov/dnav/pet/pet_sum_sndw_a_epllpz_sae_mbbl_w.htm)). The 880 weeks from 1993-03-05 to 2014-12-26 are kept as published, equal EIA's inclusive series `W_EPLLPZ_SAE_NUS_MBBL`, and are labelled as including propylene at terminals, with a warning. A range that crosses 2015-01-02 is warned: on that week the inclusive series gives 75,650 and this series 72,005 thousand barrels, a difference of 3,645 (4.82 %), so the step from 77,244 on 2014-12-26 to 72,005 (−5,239) is mostly the change of definition; on the inclusive basis the fall is 1,594.

Prompt:

> What were US crude oil stocks excluding the SPR each week from 20 November to 11 December 2026?

Arguments:

```json
{
  "feed": "petroleum_weekly",
  "series": "WCESTUS1",
  "start_date": "2026-11-20",
  "end_date": "2026-12-11"
}
```

Result:

```json
{
  "feed": "petroleum_weekly",
  "series": "WCESTUS1",
  "series_name": "U.S. Ending Stocks excluding SPR of Crude Oil, Weekly",
  "unit": "Thousand Barrels",
  "start_date": "2026-11-20",
  "end_date": "2026-12-11",
  "covered": {
    "first_week_ending": "1982-08-20",
    "last_week_ending": "2026-12-11"
  },
  "n_weeks": 4,
  "weeks": [
    {
      "week_ending": "2026-11-20",
      "value": 418906
    },
    {
      "week_ending": "2026-11-27",
      "value": 422194
    },
    {
      "week_ending": "2026-12-04",
      "value": 424555
    },
    {
      "week_ending": "2026-12-11",
      "value": 422481
    }
  ],
  "weeks_without_value": [],
  "inventory_definitions": [
    {
      "first_week_ending": "2026-11-20",
      "last_week_ending": "2026-12-11",
      "definition": "U.S. Ending Stocks excluding SPR of Crude Oil, Weekly"
    }
  ],
  "source": {
    "publisher": "U.S. Energy Information Administration",
    "address": "https://www.eia.gov/opendata/bulk/PET.zip",
    "release_date": "2026-12-16T20:04:45-05:00",
    "retrieved_utc": "2026-12-19T12:46:49+00:00",
    "last_week_on_file": "2026-12-11",
    "file_sha256": "0a24daeb90b1952aa25ece6cd07b4ba9311865aa50a7086a15cb4ba71cb2bf73",
    "csv_sha256": "5c1ea731e9698f3fc79984d513e00b5334b5dd3e4be9005ceaa68d1bf7b0eec7",
    "licence": "US Government public domain. EIA asks that it be named as the source with the publication date.",
    "licence_url": "https://www.eia.gov/about/copyrights_reuse.php"
  }
}
```

Warning: The range ends at the last week on file (2026-12-11), released 2026-12-16 and retrieved 2026-12-19. EIA publishes a new week each week and may revise recent weeks.

Check: `scripts/mcp/build_eia_weekly_series_golden.py` runs the worldenergydata engine `worldenergydata.eia.weekly_series.mcp_tool` on its own copy of the snapshot and stops if the website copies differ byte for byte; the four weeks are the WCESTUS1 column of `petroleum_weekly.csv` for those weeks.

Limits: values as EIA published them on the release date (EIA may revise earlier weeks); the snapshot ends at 2026-12-11 until the weekly extract is refreshed; only the 31 listed series; `WPRSTUS1` changes definition at 2015-01-02.

Source: U.S. Energy Information Administration, bulk files https://www.eia.gov/opendata/bulk/PET.zip and https://www.eia.gov/opendata/bulk/NG.zip; US Government work, reuse terms https://www.eia.gov/about/copyrights_reuse.php.
