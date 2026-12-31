# `oil_price_history`

`oil_price_history` returns EIA oil prices over a period as published: the monthly Cushing, OK WTI spot price (1986-01 onward, each month the unweighted mean of the daily closes) and the US crude oil first purchase price (annual from 1859, monthly from 1974-01). Supply `series` (`wti_spot_monthly` or `us_first_purchase`), `start` and `end` (YYYY-MM or YYYY, inclusive) and, optionally, `frequency` (`monthly`, the default, or `annual` for the first purchase series). It returns every price (`prices`), the simple mean of the rows, the lowest and highest row, and the source address, terms, retrieval date, last period and sha256 of the file. The tables are copies of the worldenergydata files `data/wti-monthly.csv` and `data/modules/oil_price/us_crude_oil_first_purchase_price.csv`; the engine is `worldenergydata.lower_tertiary.wti_prices._load_local_snapshot_prices`. Prices are nominal dollars: no inflation adjustment and no forecast. Annual WTI is refused: EIA's annual WTI average is a mean of daily closes, not of months. A range outside the file, a monthly first purchase request before 1974 and an end before the start are refused, with the covered range in the message. A range that ends at the last period on file carries a warning that EIA may have published or revised later periods.

Prompt:

> What was the average monthly WTI spot price from January 2015 to December 2020?

Arguments:

```json
{
  "series": "wti_spot_monthly",
  "start": "2015-01",
  "end": "2020-12"
}
```

Result:

```json
{
  "series": "wti_spot_monthly",
  "frequency": "monthly",
  "unit": "USD per barrel, nominal",
  "start": "2015-01",
  "end": "2020-12",
  "prices": [
    {
      "date": "2015-01",
      "usd_per_bbl": 47.22
    },
    {
      "date": "2015-02",
      "usd_per_bbl": 50.58
    },
    {
      "date": "2015-03",
      "usd_per_bbl": 47.82
    },
    {
      "date": "2015-04",
      "usd_per_bbl": 54.45
    },
    {
      "date": "2015-05",
      "usd_per_bbl": 59.27
    },
    {
      "date": "2015-06",
      "usd_per_bbl": 59.82
    },
    {
      "date": "2015-07",
      "usd_per_bbl": 50.9
    },
    {
      "date": "2015-08",
      "usd_per_bbl": 42.87
    },
    {
      "date": "2015-09",
      "usd_per_bbl": 45.48
    },
    {
      "date": "2015-10",
      "usd_per_bbl": 46.22
    },
    {
      "date": "2015-11",
      "usd_per_bbl": 42.44
    },
    {
      "date": "2015-12",
      "usd_per_bbl": 37.19
    },
    {
      "date": "2016-01",
      "usd_per_bbl": 31.68
    },
    {
      "date": "2016-02",
      "usd_per_bbl": 30.32
    },
    {
      "date": "2016-03",
      "usd_per_bbl": 37.55
    },
    {
      "date": "2016-04",
      "usd_per_bbl": 40.75
    },
    {
      "date": "2016-05",
      "usd_per_bbl": 46.71
    },
    {
      "date": "2016-06",
      "usd_per_bbl": 48.76
    },
    {
      "date": "2016-07",
      "usd_per_bbl": 44.65
    },
    {
      "date": "2016-08",
      "usd_per_bbl": 44.72
    },
    {
      "date": "2016-09",
      "usd_per_bbl": 45.18
    },
    {
      "date": "2016-10",
      "usd_per_bbl": 49.78
    },
    {
      "date": "2016-11",
      "usd_per_bbl": 45.66
    },
    {
      "date": "2016-12",
      "usd_per_bbl": 51.97
    },
    {
      "date": "2017-01",
      "usd_per_bbl": 52.5
    },
    {
      "date": "2017-02",
      "usd_per_bbl": 53.47
    },
    {
      "date": "2017-03",
      "usd_per_bbl": 49.33
    },
    {
      "date": "2017-04",
      "usd_per_bbl": 51.06
    },
    {
      "date": "2017-05",
      "usd_per_bbl": 48.48
    },
    {
      "date": "2017-06",
      "usd_per_bbl": 45.18
    },
    {
      "date": "2017-07",
      "usd_per_bbl": 46.63
    },
    {
      "date": "2017-08",
      "usd_per_bbl": 48.04
    },
    {
      "date": "2017-09",
      "usd_per_bbl": 49.82
    },
    {
      "date": "2017-10",
      "usd_per_bbl": 51.58
    },
    {
      "date": "2017-11",
      "usd_per_bbl": 56.64
    },
    {
      "date": "2017-12",
      "usd_per_bbl": 57.88
    },
    {
      "date": "2018-01",
      "usd_per_bbl": 63.7
    },
    {
      "date": "2018-02",
      "usd_per_bbl": 62.23
    },
    {
      "date": "2018-03",
      "usd_per_bbl": 62.73
    },
    {
      "date": "2018-04",
      "usd_per_bbl": 66.25
    },
    {
      "date": "2018-05",
      "usd_per_bbl": 69.98
    },
    {
      "date": "2018-06",
      "usd_per_bbl": 67.87
    },
    {
      "date": "2018-07",
      "usd_per_bbl": 70.98
    },
    {
      "date": "2018-08",
      "usd_per_bbl": 68.06
    },
    {
      "date": "2018-09",
      "usd_per_bbl": 70.23
    },
    {
      "date": "2018-10",
      "usd_per_bbl": 70.75
    },
    {
      "date": "2018-11",
      "usd_per_bbl": 56.96
    },
    {
      "date": "2018-12",
      "usd_per_bbl": 49.52
    },
    {
      "date": "2019-01",
      "usd_per_bbl": 51.38
    },
    {
      "date": "2019-02",
      "usd_per_bbl": 54.95
    },
    {
      "date": "2019-03",
      "usd_per_bbl": 58.15
    },
    {
      "date": "2019-04",
      "usd_per_bbl": 63.86
    },
    {
      "date": "2019-05",
      "usd_per_bbl": 60.83
    },
    {
      "date": "2019-06",
      "usd_per_bbl": 54.66
    },
    {
      "date": "2019-07",
      "usd_per_bbl": 57.35
    },
    {
      "date": "2019-08",
      "usd_per_bbl": 54.81
    },
    {
      "date": "2019-09",
      "usd_per_bbl": 56.95
    },
    {
      "date": "2019-10",
      "usd_per_bbl": 53.96
    },
    {
      "date": "2019-11",
      "usd_per_bbl": 57.03
    },
    {
      "date": "2019-12",
      "usd_per_bbl": 59.88
    },
    {
      "date": "2020-01",
      "usd_per_bbl": 57.52
    },
    {
      "date": "2020-02",
      "usd_per_bbl": 50.54
    },
    {
      "date": "2020-03",
      "usd_per_bbl": 29.21
    },
    {
      "date": "2020-04",
      "usd_per_bbl": 16.55
    },
    {
      "date": "2020-05",
      "usd_per_bbl": 28.56
    },
    {
      "date": "2020-06",
      "usd_per_bbl": 38.31
    },
    {
      "date": "2020-07",
      "usd_per_bbl": 40.71
    },
    {
      "date": "2020-08",
      "usd_per_bbl": 42.34
    },
    {
      "date": "2020-09",
      "usd_per_bbl": 39.63
    },
    {
      "date": "2020-10",
      "usd_per_bbl": 39.4
    },
    {
      "date": "2020-11",
      "usd_per_bbl": 40.94
    },
    {
      "date": "2020-12",
      "usd_per_bbl": 47.02
    }
  ],
  "n_periods": 72,
  "mean_usd_per_bbl": 50.644444444444446,
  "lowest": {
    "date": "2020-04",
    "usd_per_bbl": 16.55
  },
  "highest": {
    "date": "2018-07",
    "usd_per_bbl": 70.98
  },
  "source": {
    "publisher": "U.S. Energy Information Administration",
    "title": "Cushing, OK WTI spot price FOB, monthly (EIA series RWTC)",
    "url": "https://www.eia.gov/dnav/pet/PET_PRI_SPT_S1_M.htm",
    "terms": "https://www.eia.gov/about/copyrights_reuse.php",
    "licence": "US Government work, public domain",
    "retrieved": "2026-12-18",
    "last_period": "2026-11",
    "csv_sha256": "677f6591f9a5863288888dd85c205c519b4cd8299611277cb7918ce3d91089d1"
  }
}
```

Check: `scripts/mcp/build_oil_price_history_golden.py` reads the worldenergydata CSV files with Python's csv module and takes the mean with statistics.fmean: 72 months, mean 50.644 USD/bbl, as issue #922 states (50.64). WTI 2020-03 is 29.21 USD/bbl, the row `2020-03-15,29.21` of `data/wti-monthly.csv`; first purchase 1859 is 16.00 USD/bbl, the row `annual,1859,16.00`.

Sources: U.S. Energy Information Administration, Spot Prices for Crude Oil and Petroleum Products, https://www.eia.gov/dnav/pet/PET_PRI_SPT_S1_M.htm (through the datasets/oil-prices mirror, checked against the EIA bulk series PET.RWTC.M retrieved 2026-12-18); EIA bulk file PET.zip, series PET.F000000__3.A and PET.F000000__3.M, https://www.eia.gov/opendata/bulk/PET.zip, retrieved 2026-12-18. US Government work; reuse terms https://www.eia.gov/about/copyrights_reuse.php.
