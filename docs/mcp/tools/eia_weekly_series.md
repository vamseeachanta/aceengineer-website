# `eia_weekly_series`

`eia_weekly_series` returns one US weekly series in its published unit. The snapshot holds 23 petroleum series starting in 1982 or later and 8 working gas storage series starting in 2010. Petroleum covers crude and product stocks, refinery inputs and utilisation, production, imports, exports and product supplied. Gas covers the Lower 48, five regions, salt and nonsalt storage.

The tool returns the series name, unit and coverage, then the published values in `weeks`, oldest first. It lists gaps in `weeks_without_value` without filling them. The source includes the release date, retrieval time, last week on file, reuse terms and file digests. The tool warns when a range reaches the last week on file.

All four inputs must be strings. Choose `petroleum_weekly` or `gas_storage_weekly` for `feed` and a listed `series` ID for that feed. Use real calendar dates in `YYYY-MM-DD` format for `start_date` and `end_date`. Both must fall within the series coverage, in order, at most 530 weeks apart. The inclusive range must contain at least one published week. The server checks series membership before parsing the dates.

## Comparing weeks

`inventory_definitions` labels the returned weeks on either side of 2015-01-02 for total stocks (`WTTSTUS1`) and propane (`WPRSTUS1`). Both series warn when the result includes earlier weeks. A result spanning the change gives two periods and warns against comparing them directly. The published values stay unchanged. Other series use the EIA name throughout. Where the history has not been checked, a consistent definition is assumed.

### Total US crude oil and petroleum product stocks

[EIA's stocks table](https://www.eia.gov/dnav/pet/pet_stoc_wstk_dcu_nus_w.htm) says the revision removed propylene held at terminals from totals back to the week ending 2015-01-02. Inclusion in earlier totals is **assumed** from that date.

[Published totals](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=W&n=PET&s=WTTSTUS1) rose from 1,797,611 on 2014-12-26 to 1,802,762 on 2015-01-02, a rise of 5,151 thousand barrels. Adding back the 3,645 thousand barrels of terminal propylene would give 1,806,407 for the second week and a rise of 8,796 on the assumed earlier basis. The tool returns only the published totals.

A separate warning applies to every range containing 2016-09-30, even that week alone. The totals on 2016-09-23, 2016-09-30 and 2016-10-07 are 2,052,596, 2,010,784 and 2,036,318 thousand barrels. The changes of −41,812 and +25,534 may reflect different reporting bases. [EIA documented a change to commercial crude oil lease stocks](https://www.eia.gov/todayinenergy/detail.php?id=28292). Its connection to this single week in the broader total is **assumed**.

### Propane and propylene stocks

For propane (`WPRSTUS1`), [EIA removed terminal propylene going back to 2015-01-02](https://www.eia.gov/dnav/pet/pet_sum_sndw_a_epllpz_sae_mbbl_w.htm). The 880 earlier published weeks from 1993-03-05 through 2014-12-26 match [EIA’s inclusive series](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=W&n=PET&s=W_EPLLPZ_SAE_NUS_MBBL). The tool labels those weeks as including terminal propylene and warns when they appear.

On 2015-01-02 the inclusive series gives 75,650 thousand barrels and [the exclusive series](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=W&n=PET&s=WPRSTUS1) gives 72,005. The difference is 3,645 thousand barrels, or 4.82% of the inclusive value. The apparent drop from 77,244 on 2014-12-26 is 5,239 thousand barrels. On the same inclusive basis, the drop is 1,594.

## Example

> What were US crude oil stocks excluding the SPR each week from 20 November to 11 December 2026?

### Arguments

```json
{
  "feed": "petroleum_weekly",
  "series": "WCESTUS1",
  "start_date": "2026-11-20",
  "end_date": "2026-12-11"
}
```

### Result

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

## Source and checks

`scripts/mcp/build_eia_weekly_series_golden.py` checks the CSV copies against the worldenergydata snapshot in `data/modules/eia/weekly/` and runs `worldenergydata.eia.weekly_series.mcp_tool`. The example uses the four corresponding entries in the `WCESTUS1` column of `petroleum_weekly.csv`.

The source is the U.S. Energy Information Administration ([reuse terms](https://www.eia.gov/about/copyrights_reuse.php)). The release dates, archive sizes and archive digests for PET.zip and NG.zip come from the upstream metadata and are assumed correct. The snapshot ends on 2026-12-11. Later releases and revisions require a refresh.

## Continual improvement

Automate weekly refreshes and record definition changes in the upstream metadata so all consumers can flag them consistently.
