"""Download the official series for the AI and work article into a cache folder.

  python3 scripts/articles/ai_work_fetch.py CACHE_DIR [--only bls|matrix|btos|exposure|snap|other|market]

BLS API v2: without a key it returns 10 years and 25 series per request, 25 requests a day.
Set BLS_API_KEY to fetch 20 years at once. Sources that refuse scripts (SSA, DOL, BLS news
releases, S&P) are read by hand into docs/research/2027-work-trends/recorded-sources.json.
"""
import json, os, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
import ai_work_series as S

API = "https://api.bls.gov/publicAPI/v2/timeseries/data/"
MATRIX = "https://data.bls.gov/projections/nationalMatrix?queryParams={}&ioType=i"
FILES = {
    "btos_sector.xlsx": "https://www.census.gov/hfp/btos/downloads/Sector.xlsx",
    "btos_national.xlsx": "https://www.census.gov/hfp/btos/downloads/National.xlsx",
    "job_exposure.csv": "https://huggingface.co/datasets/Anthropic/EconomicIndex/resolve/main/labor_market_impacts/2026_12/job_exposure.csv",
    "indeed_sector.csv": "https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/master/US/job_postings_by_sector_US.csv",
    "indeed_aggregate.csv": "https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/master/US/aggregate_job_postings_US.csv",
    "nyfed_majors.csv": "https://www.newyorkfed.org/medialibrary/research/interactives/data/college-labor-market/college-labor-outcomes-by-major-data.csv",
    "snap_annual.pdf": "https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-annualsummary-12.pdf",
}
WINDOWS = [(2016, 2025), (2026, 2026), (2006, 2015)]


def get(url, data=None):
    headers = {"User-Agent": "aceengineer-data-script/1.0"}
    if data:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def bls(cache):
    ids = S.all_series()
    key = os.environ.get("BLS_API_KEY")
    windows = [(2006, 2026)] if key else WINDOWS
    for start, end in windows:
        for b in range(0, len(ids), 50 if key else 25):
            path = os.path.join(cache, f"bls_{start}_{end}_{b // 25}.json")
            if os.path.exists(path):
                continue
            body = {"seriesid": ids[b:b + (50 if key else 25)], "startyear": str(start), "endyear": str(end)}
            if key:
                body["registrationkey"] = key
            out = json.loads(get(API, json.dumps(body).encode()))
            if out.get("status") != "REQUEST_SUCCEEDED":
                sys.exit(f"BLS refused: {out.get('message')}")
            out["retrieved"] = time.strftime("%Y-%m-%d")
            json.dump(out, open(path, "w"))
            print(path, out.get("message"))


def matrix(cache):
    for code in S.matrix_codes():
        path = os.path.join(cache, f"matrix_{code}.html")
        if not os.path.exists(path):
            page = get(MATRIX.format(code))
            open(path, "wb").write(page)
            print(path)
            time.sleep(1)


def files(cache, names):
    for name in names:
        path = os.path.join(cache, name)
        if not os.path.exists(path):
            body = get(FILES[name])
            open(path, "wb").write(body)
            print(path)


if __name__ == "__main__":
    cache = sys.argv[1]
    only = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--only" else None
    os.makedirs(cache, exist_ok=True)
    if only in (None, "exposure", "btos", "snap", "other"):
        files(cache, [n for n in FILES if only is None or n.startswith({"exposure": "job", "btos": "btos", "snap": "snap", "other": ("indeed", "nyfed")}[only])])
    if only in (None, "matrix"):
        matrix(cache)
    if only in (None, "bls"):
        bls(cache)
    if only in (None, "market"):
        import ai_work_market
        ai_work_market.fetch(cache)
