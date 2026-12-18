# NDBC wave data sources (fetched 2026-12-17)

## Station
NOAA NDBC station 42040, "LUKE OFFSHORE TEST PLATFORM - 63 NM South of Dauphin Island, AL", 29.207 N 88.237 W.
Station page: https://www.ndbc.noaa.gov/station_page.php?station=42040 (fetched 2026-12-17; page also notes the buoy was retrieved on 06/26/26, which does not affect the 2024 archive).
Chosen because its 2024 file had the most valid WVHT records of the Gulf buoys tried (42001, 42002, 42019, 42020, 42040 downloaded; 42003 and 42039 have no 2024 file, HTTP 404).

## Raw file (both outputs)
- Source: NOAA National Data Buoy Center, historical standard meteorological data, 2024.
- URL: https://www.ndbc.noaa.gov/data/historical/stdmet/42040h2024.txt.gz
- Fetched: 2026-12-17 with curl, saved to raw/42040h2024.txt.gz
- sha256: 68ff0a20fba382a2baa5821a67395f7173687216629f8189e390c21874e50cef
- Format: 10-minute records (52,701 rows); wave fields (WVHT, DPD) are filled at minute :10 and :40 of each hour, 99.00 elsewhere.
- Field definitions: https://www.ndbc.noaa.gov/faq/measdes.shtml . Quoted (fetched 2026-12-17): "Dominant wave period (seconds) is the period with the maximum wave energy."
- worldenergydata NDBC module was NOT run (it may write a cache inside the repo; instructions said not to modify that repo). Raw file fetched directly; logic in process.py.

## Licence / terms
NDBC is part of the NOAA National Weather Service; the footer of https://www.ndbc.noaa.gov/ links to https://www.weather.gov/disclaimer (checked 2026-12-17). That page states:

> "The information on National Weather Service (NWS) Web pages are in the public domain, unless specifically noted otherwise, and may be used without charge for any lawful purpose so long as you do not: 1) claim it is your own (e.g., by claiming copyright for NWS information -- see below), 2) use it in a manner that implies an endorsement or affiliation with NOAA/NWS, or 3) modify its content and then present it as official government material."

Suggested credit line: "Wave data: NOAA National Data Buoy Center, station 42040, 2024 historical standard meteorological file. Public domain (US Government work); processed by the author."

## Processing
Code: process.py (this folder). Command run:
`python3 -I process.py raw/42040h2024.txt.gz . 2024-03-21T00`

### hs_series.json
- 300 WVHT values, 3-hour step, from 2024-03-21 00:00 to 2024-04-27 09:00 UTC (marks). Each value is the record stamped HH:10 (nearest wave record to the mark). No gaps, missing_filled = 0.
- Earlier windows from Jan to 20 Mar 2024 each contain at least one missing (99.00) value at an HH:10 mark (first gaps found at 2024-01-09 00:10, 2024-03-09 21:10, 2024-03-18 18:10), so the first complete spring window was used.
- Max Hs 4.21 m; 68 of 300 points exceed 1.5 m.

### scatter.json
- All native 2024 records with WVHT and DPD both valid: n = 16,658. Hs bins 0.5 m (centres 0.25 to 4.75), Tp bins 2 s (centres 3 to 17). No DPD below 2 s.
- n_dropped_invalid = 36,043 = 35,182 met-only 10-minute rows with no wave data + 861 rows with WVHT valid but DPD missing.
- Hs <= 1.5 m: 12,744 of 16,658 = 76.5 %. (Summing the first three Hs bins, [0, 1.5), gives 76.2 %; values of exactly 1.50 fall in the 1.75 bin.)
- Tp is DPD (dominant period, period of max spectral energy), a peak-period estimate at spectral-band resolution.

## Verification (re-read raw with zgrep/awk, independent of process.py)
Series spot-checks, index -> raw line -> WVHT, all match:
- 0 -> 2024 03 21 00 10 -> 0.30
- 1 -> 2024 03 21 03 10 -> 0.28
- 57 -> 2024 03 28 03 10 -> 1.17
- 150 -> 2024 04 08 18 10 -> 1.15
- 233 -> 2024 04 19 03 10 -> 0.75
- 299 -> 2024 04 27 09 10 -> 1.44
Scatter totals (awk over raw): rows 52,701; WVHT valid 17,519; WVHT and DPD valid 16,658 (= scatter n_records, = sum of counts); both valid and Hs > 1.5: 3,914.

## Not verified
- Data quality beyond NDBC's own flags (99.00) was not assessed; values used as published.
