"""Monthly oil for one BSEE field from OGOR-A delimited files.

Usage: python3 -I process.py RAW_DIR FIELD [FIELD ...] [--out OUT_JSON --start YYYYMM --end YYYYMM]

OGOR-A columns (BSEE OGOR-A delimited layout, 19 fields):
 0 lease, 1 completion, 2 production date YYYYMM, 3 days on prod, 4 product code,
 5 oil bbl, 6 gas mcf, 7 water bbl, 8 API well, 9 well status, 10 area/block,
 11 operator num, 12 operator name, 13 BOEM field, ...
Oil is summed over all leases/completions with that field code, per month.
Rate = monthly volume / calendar days in month.
"""
import calendar
import csv
import glob
import json
from itertools import pairwise
import os
import sys
from collections import defaultdict


def load(raw_dir, fields):
    vol = {f: defaultdict(float) for f in fields}
    leases = {f: set() for f in fields}
    for path in sorted(glob.glob(os.path.join(raw_dir, "ogora*delimit.txt"))):
        with open(path, newline="", encoding="latin-1") as fh:
            for row in csv.reader(fh):
                if len(row) < 14:
                    continue
                fld = row[13].strip()
                if fld in vol:
                    vol[fld][row[2].strip()] += float(row[5] or 0)
                    leases[fld].add(row[0].strip())
    return vol, leases


def main(argv):
    args = argv[1:]
    out = start = end = None
    if "--out" in args:
        i = args.index("--out"); out = args[i + 1]; del args[i:i + 2]
    if "--start" in args:
        i = args.index("--start"); start = args[i + 1]; del args[i:i + 2]
    if "--end" in args:
        i = args.index("--end"); end = args[i + 1]; del args[i:i + 2]
    raw_dir, fields = args[0], args[1:]
    vol, leases = load(raw_dir, fields)
    for f in fields:
        months = sorted(vol[f])
        print(f, "leases:", sorted(leases[f]))
        for m in months:
            y, mo = int(m[:4]), int(m[4:])
            d = calendar.monthrange(y, mo)[1]
            print(f"  {m} {vol[f][m]:>12.0f} bbl {vol[f][m]/d:>9.0f} bopd")
        years = defaultdict(float)
        for m in months:
            years[m[:4]] += vol[f][m]
        print("  annual:", {k: round(v) for k, v in years.items()})
    if out and len(fields) == 1:
        f = fields[0]
        months = [m for m in sorted(vol[f]) if (not start or m >= start) and (not end or m <= end)]
        if not months:
            sys.exit(f"{f}: no production months in the selected range")
        # decline_and_eur infers every date from first_month and the rate index.
        for previous, current in pairwise(months):
            year, month = int(previous[:4]), int(previous[4:])
            if current != f"{year + month // 12:04d}{month % 12 + 1:02d}":
                sys.exit(f"{f}: production gap between {previous} and {current}")
        bbl = [round(vol[f][m]) for m in months]
        rate = [round(vol[f][m] / calendar.monthrange(int(m[:4]), int(m[4:]))[1], 1) for m in months]
        years = defaultdict(float)
        for m in sorted(vol[f]):
            years[m[:4]] += vol[f][m]
        json.dump({
            "field_code": f,
            "leases": sorted(leases[f]),
            "first_month": f"{months[0][:4]}-{months[0][4:]}",
            "months": [f"{m[:4]}-{m[4:]}" for m in months],
            "monthly_oil_bbl": bbl,
            "monthly_oil_rate_bopd": rate,
            "annual_oil_bbl_from_monthly": {k: round(v) for k, v in years.items()},
        }, open(out, "w"), indent=1)


if __name__ == "__main__":
    main(sys.argv)
