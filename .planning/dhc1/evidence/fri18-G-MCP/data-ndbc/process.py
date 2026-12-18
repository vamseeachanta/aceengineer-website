"""Build hs_series.json and scatter.json from NOAA NDBC historical stdmet file.
Usage: python3 -I process.py <raw 42040h2024.txt.gz> <outdir> <start YYYY-MM-DDTHH>
Raw source: https://www.ndbc.noaa.gov/data/historical/stdmet/42040h2024.txt.gz
"""
import gzip, sys, json, math, datetime as dt

raw, outdir, start = sys.argv[1], sys.argv[2], sys.argv[3]
STATION, YEAR, MISSING = "42040", 2024, 99.0
rows = [l.split() for l in gzip.open(raw, "rt") if not l.startswith("#")]
# columns: YY MM DD hh mm WDIR WSPD GST WVHT DPD APD ...
recs = []
for r in rows:
    t = dt.datetime(int(r[0]), int(r[1]), int(r[2]), int(r[3]), int(r[4]))
    recs.append((t, float(r[8]), float(r[9])))

# ---- 1. Hs series: WVHT from the hh:10 record at each 3-hour mark hh = 00,03,...
by_time = {t: (h, p) for t, h, p in recs}
t0 = dt.datetime.fromisoformat(start)
assert t0.hour % 3 == 0
series, stamps = [], []
for i in range(300):
    mark = t0 + dt.timedelta(hours=3 * i)
    t = mark + dt.timedelta(minutes=10)
    h = by_time.get(t, (MISSING,))[0]
    if h >= MISSING:
        sys.exit(f"missing WVHT at {t}; choose another window")
    series.append(h); stamps.append(t)
json.dump({
    "station": STATION,
    "start_utc": stamps[0].strftime("%Y-%m-%dT%H:%MZ"),
    "end_utc": stamps[-1].strftime("%Y-%m-%dT%H:%MZ"),
    "time_step_hours": 3,
    "sampling_note": "Value at each 3-hour mark HH is the NDBC wave record stamped HH:10 UTC (nearest wave record to the mark; this file has wave records at :10 and :40 each hour).",
    "hs_series_m": series,
    "missing_filled": 0,
}, open(f"{outdir}/hs_series.json", "w"), indent=1)

# ---- 2. Scatter: all native records with valid WVHT and DPD for the year
HS_W, TP_W, TP_0 = 0.5, 2.0, 2.0   # Hs bins [0,0.5),[0.5,1.0)...; Tp bins [2,4),[4,6)...
cells, n_valid, n_bad, n_below = {}, 0, 0, 0
for t, h, p in recs:
    if t.year != YEAR: continue
    if h >= MISSING or p >= MISSING or h < 0 or p <= 0:
        n_bad += 1; continue
    i = int(math.floor(h / HS_W))
    j = int(math.floor((p - TP_0) / TP_W))
    if j < 0: j = 0; n_below += 1     # DPD < 2 s folded into first bin
    cells[(i, j)] = cells.get((i, j), 0) + 1
    n_valid += 1
ni = max(i for i, _ in cells) + 1
nj = max(j for _, j in cells) + 1
counts = [[cells.get((i, j), 0) for j in range(nj)] for i in range(ni)]
json.dump({
    "station": STATION, "year": YEAR,
    "Hs": [round(HS_W * (i + 0.5), 2) for i in range(ni)],
    "Tp": [TP_0 + TP_W * (j + 0.5) for j in range(nj)],
    "counts": counts,
    "n_records": n_valid,
    "n_dropped_invalid": n_bad,
    "n_dpd_below_2s_folded_into_first_bin": n_below,
    "bin_edges_note": "Hs bins are [k*0.5, (k+1)*0.5) m; Tp bins are [2+2k, 4+2k) s; centres listed. Only trailing empty rows/columns are absent.",
    "record_note": "Counts are native NDBC wave records (two per hour in this file, stamped :10 and :40), not hourly averages; percentages are unaffected to first order.",
    "note": "Tp here is NDBC DPD, dominant wave period: the period with maximum wave energy in the spectrum, i.e. a peak period estimate (band-centre resolution), not a fitted spectral Tp.",
}, open(f"{outdir}/scatter.json", "w"), indent=1)
print("series max", max(series), "n>1.5", sum(h > 1.5 for h in series), stamps[0], stamps[-1])
print("scatter n", n_valid, "dropped", n_bad, "below2", n_below, "rows", ni, "cols", nj)
le = sum(sum(r) for r in counts[:3])
print("pct Hs<=1.5 (bins below 1.5)", round(100 * le / n_valid, 2))
print("pct Hs<=1.5 exact", round(100 * sum(1 for t, h, p in recs if t.year == YEAR and h < MISSING and p < MISSING and h <= 1.5) / n_valid, 2))
