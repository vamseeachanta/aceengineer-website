# `oil_price_history`

The tool returns the US crude oil first purchase price for each requested month or year in nominal USD per barrel. It gives each period equal weight in the mean and reports the earliest date for a tied low or high. It makes no inflation adjustment or forecast.

## Inputs and coverage

Use `series` set to `us_first_purchase` and supply inclusive `start` and `end` dates. All fields take strings. The optional `frequency` defaults to `monthly`.

| Frequency | Date format | First period | Last period |
| --- | --- | --- | --- |
| `monthly` | YYYY-MM or YYYY | 1974-01 | 2026-09 |
| `annual` | YYYY | 1859 | 2025 |

For monthly prices a start year means January and an end year means December. Annual requests use EIA’s published annual prices. A reversed range or a date outside the file returns the covered range and a correction. For prices before 1974, request annual data. The tool never shortens a range. If the request ends at the last available period, a warning flags possible revisions or later releases.

## Example

> What was the average US crude oil first purchase price from January to June 1974?

Arguments:

```json
{
  "series": "us_first_purchase",
  "start": "1974-01",
  "end": "1974-06"
}
```

Result:

```json
{
  "series": "us_first_purchase",
  "frequency": "monthly",
  "unit": "USD per barrel, nominal",
  "start": "1974-01",
  "end": "1974-06",
  "prices": [
    {
      "date": "1974-01",
      "usd_per_bbl": 6.95
    },
    {
      "date": "1974-02",
      "usd_per_bbl": 6.87
    },
    {
      "date": "1974-03",
      "usd_per_bbl": 6.77
    },
    {
      "date": "1974-04",
      "usd_per_bbl": 6.77
    },
    {
      "date": "1974-05",
      "usd_per_bbl": 6.87
    },
    {
      "date": "1974-06",
      "usd_per_bbl": 6.85
    }
  ],
  "n_periods": 6,
  "mean_usd_per_bbl": 6.846666666666667,
  "lowest": {
    "date": "1974-03",
    "usd_per_bbl": 6.77
  },
  "highest": {
    "date": "1974-01",
    "usd_per_bbl": 6.95
  },
  "source": {
    "publisher": "U.S. Energy Information Administration",
    "title": "U.S. crude oil first purchase price (EIA bulk file PET.zip, series PET.F000000__3.A and PET.F000000__3.M)",
    "url": "https://www.eia.gov/opendata/bulk/PET.zip",
    "terms": "https://www.eia.gov/about/copyrights_reuse.php",
    "licence": "US Government work, public domain",
    "retrieved": "2026-12-18",
    "last_period": "2026-09",
    "csv_sha256": "4cacd333ff7826b8b740d2dbf6005d964f0c26b1dd3e581f565980826a1d0ce1"
  }
}
```

The six monthly prices sum to 41.08. Dividing by six gives 6.846667 USD per barrel to six decimal places, or **6.85 USD per barrel** to the nearest cent. March and April share the low of 6.77, so the tool returns March.

## Sources and reuse

The [EIA bulk file](https://www.eia.gov/opendata/bulk/PET.zip) identifies EIA as the source of [annual series PET.F000000__3.A](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=F000000__3&f=A) and [monthly series PET.F000000__3.M](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=F000000__3&f=M). These US government series are in the public domain under [EIA’s reuse terms](https://www.eia.gov/about/copyrights_reuse.php).

The tool reads a copy of `data/modules/oil_price/us_crude_oil_first_purchase_price.csv` from worldenergydata commit `2d9a2c7f`. Its metadata records retrieval on 2026-12-18. Each result gives the source, terms, retrieval date, last period and CSV SHA-256.

EIA publishes the separate [Cushing WTI spot series](https://www.eia.gov/dnav/pet/PET_PRI_SPT_S1_M.htm) from Thomson Reuters. The bulk record for `PET.RWTC.M` names Thomson-Reuters as the copyright holder. The tool excludes that table and refuses `wti_spot_monthly` requests.

## Continual improvement

On each refresh, recheck the source and copyright fields in EIA’s bulk records and compare both series with the pinned CSV.
