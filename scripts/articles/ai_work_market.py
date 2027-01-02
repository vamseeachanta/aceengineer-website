"""Market value of the 11 sectors for the AI and work article, from Aswath Damodaran's NYU Stern data.

  python3 scripts/articles/ai_work_market.py CACHE fetch   # download the two yearly files
  uv run --with xlrd python3 scripts/articles/ai_work_market.py CACHE patch
        # write market value into docs/research/2027-work-trends/official-data.json
        # without rebuilding the BLS and Census inputs (ai_work_build.py calls market() too)

DollarUS.xls gives aggregated market capitalization of US companies by Damodaran industry.
indname.xls lists every company with its industry and its primary (GICS-style) sector.
Each industry goes to the sector most of its US companies carry in indname.xls; split industries
are listed with their counts. Market value says how large a sector is on the stock market, not how
AI affects it, so the score does not use it.
"""
import collections, datetime, email.utils, json, os, sys, time, urllib.request

BASE = "https://pages.stern.nyu.edu/~adamodar/pc/datasets/"
FILES = {"DollarUS.xls": BASE + "DollarUS.xls", "indname.xls": BASE + "indname.xls"}
PAGE = "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datacurrent.html"
SOURCE = "Aswath Damodaran, NYU Stern, Dollar value measures by industry, US companies (DollarUS.xls)"
# Damodaran's sector labels against the article's sector names.
SECTOR_NAME = {"Energy": "Energy", "Materials": "Materials", "Industrials": "Industrials",
               "Consumer Discretionary": "Consumer discretionary", "Consumer Staples": "Consumer staples",
               "Health Care": "Health care", "Financials": "Financials", "Information Technology": "Information technology",
               "Communication Services": "Communication services", "Utilities": "Utilities", "Real Estate": "Real estate"}
TOTAL_ROWS = ("Total Market", "Total Market (without financials)")


def fetch(cache):
    os.makedirs(cache, exist_ok=True)
    meta_path = os.path.join(cache, "damodaran_meta.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for name, url in FILES.items():
        path = os.path.join(cache, name)
        if os.path.exists(path):
            continue
        req = urllib.request.Request(url, headers={"User-Agent": "aceengineer-data-script/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            open(path, "wb").write(r.read())
            lm = r.headers.get("Last-Modified")
        meta[name] = {"url": url, "retrieved": time.strftime("%Y-%m-%d"),
                      "last_modified": email.utils.parsedate_to_datetime(lm).strftime("%Y-%m-%d") if lm else None}
        print(path)
    json.dump(meta, open(meta_path, "w"), indent=1)


def _xlrd():
    try:
        import xlrd
    except ImportError:
        sys.exit("xlrd is needed to read the .xls files: run with `uv run --with xlrd python3 ...`")
    return xlrd


def read_industries(path):
    xlrd = _xlrd()
    sh = xlrd.open_workbook(path).sheet_by_name("Industry Averages")
    date = datetime.date(*xlrd.xldate_as_tuple(sh.cell_value(0, 1), 0)[:3]).isoformat()
    head = sh.row_values(7)
    col = head.index("Market Cap ($ millions)")
    rows = {}
    for r in range(8, sh.nrows):
        v = sh.row_values(r)
        if v[0]:
            rows[v[0]] = {"firms": int(v[1]), "market_cap_musd": float(v[col])}
    return date, rows


def read_sectors(path):
    """Count US companies per (industry, primary sector) from indname.xls."""
    sh = _xlrd().open_workbook(path).sheet_by_name("By industry")
    head = sh.row_values(0)
    i_ind, i_sec, i_cty = head.index("Industry Group"), head.index("Primary Sector"), head.index("Country")
    counts = collections.defaultdict(collections.Counter)
    for r in range(1, sh.nrows):
        v = sh.row_values(r)
        if v[i_cty] == "United States":
            counts[v[i_ind]][v[i_sec]] += 1
    return counts


def map_industries(industries, counts):
    """Each industry goes to the sector most of its US companies carry (ties: alphabetical)."""
    out = []
    for name, row in industries.items():
        if name in TOTAL_ROWS:
            continue
        c = counts.get(name)
        if not c:
            raise SystemExit(f"no US companies listed for industry {name!r}")
        ranked = sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))
        sector = ranked[0][0]
        if sector not in SECTOR_NAME:
            raise SystemExit(f"unknown sector {sector!r} for {name!r}")
        out.append({"industry": name, "sector": SECTOR_NAME[sector], "firms": row["firms"],
                    "market_cap_musd": round(row["market_cap_musd"], 1),
                    "split": {SECTOR_NAME[k]: n for k, n in ranked} if len(ranked) > 1 else None})
    return out


def market(cache):
    meta = json.load(open(os.path.join(cache, "damodaran_meta.json")))
    date, industries = read_industries(os.path.join(cache, "DollarUS.xls"))
    mapping = map_industries(industries, read_sectors(os.path.join(cache, "indname.xls")))
    total = industries["Total Market"]["market_cap_musd"]
    summed = sum(m["market_cap_musd"] for m in mapping)
    if abs(summed - total) > 1e-6 * total:
        raise SystemExit(f"industries sum to {summed:.0f}, file total {total:.0f}")
    by_sector = {n: 0.0 for n in SECTOR_NAME.values()}
    for m in mapping:
        by_sector[m["sector"]] += m["market_cap_musd"]
    return {
        "source": SOURCE, "url": FILES["DollarUS.xls"], "companies_url": FILES["indname.xls"], "page": PAGE,
        "file_date": date, "file_last_modified": meta["DollarUS.xls"]["last_modified"],
        "retrieved": meta["DollarUS.xls"]["retrieved"],
        "unit": "US$ billion, market capitalization of US-listed US companies",
        "total_busd": round(total / 1000, 1),
        "rule": "Each Damodaran industry goes to the sector most of its US companies carry in indname.xls.",
        "note": "Kept out of the score: market value says how large a sector is on the stock market, not how AI affects it.",
        "values": {n: round(v / 1000, 1) for n, v in by_sector.items()},
        "shares": {n: round(100 * v / total, 1) for n, v in by_sector.items()},
        "mapping": sorted(mapping, key=lambda m: (m["sector"], m["industry"])),
    }


def apply(data, mv):
    """Put market value into a built data file; leaves every score untouched."""
    data["market_value"] = mv
    for s in data["sectors"]:
        s["indicators"]["market_value"] = mv["values"][s["name"]]
        s["missing"] = [k for k in s["missing"] if k != "market_value"]
    return data


if __name__ == "__main__":
    cache, step = sys.argv[1], sys.argv[2]
    if step == "fetch":
        fetch(cache)
    elif step == "patch":
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from ai_work_build import OUT
        data = apply(json.load(open(OUT)), market(cache))
        json.dump(data, open(OUT, "w"), indent=1)
        for n, v in sorted(data["market_value"]["values"].items(), key=lambda kv: -kv[1]):
            print(f"{n:24} {v:9,.1f} bn  {data['market_value']['shares'][n]:5.1f}%")
    else:
        sys.exit("step must be fetch or patch")
