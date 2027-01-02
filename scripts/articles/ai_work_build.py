"""Build docs/research/2027-work-trends/official-data.json for the AI and work article.

  python3 scripts/articles/ai_work_fetch.py CACHE_DIR     # download (see that file)
  python3 scripts/articles/ai_work_build.py CACHE_DIR     # build the data file
      (with the market value files cached: uv run --with xlrd python3 scripts/articles/ai_work_build.py CACHE_DIR)
  python3 scripts/articles/ai_work_render.py              # write the page blocks

Scores, source ratings and verdicts follow the rules in RULES below; the page prints the same rules.
Missing inputs stay None. A score uses the inputs present and its confidence drops for each missing one.
"""
import csv, glob, html, json, math, os, re, subprocess, sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ai_work_series as S
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "reusable"))
from article_tools import require  # noqa: E402
from ai_work_xlsx import sheets

ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "docs/research/2027-work-trends/official-data.json")
RECORDED = os.path.join(ROOT, "docs/research/2027-work-trends/recorded-sources.json")
CUTOFF = (2026, 12)
BASE_YEAR = 2022
HISTORY = list(range(2006, 2026))

RULES = {
    "source_rating": {
        "official": {"official statistics": 1.0, "official, experimental": 0.75, "public institution research": 0.5, "private": 0.25},
        "sample": [[100000, 1.0], [10000, 0.8], [1000, 0.6], [100, 0.4], [0, 0.2]],
        "sample_not_stated": 0.5,
        "recency_months": [[3, 1.0], [12, 0.7], [24, 0.4], [9999, 0.2]],
        "funder": {"public agency": 1.0, "private, no stake in AI": 0.7, "sells AI": 0.3},
    },
    "weights": {
        "Base": {"official": 0.35, "sample": 0.25, "recency": 0.2, "funder": 0.2},
        "Equal": {"official": 0.25, "sample": 0.25, "recency": 0.25, "funder": 0.25},
        "Official first": {"official": 0.6, "sample": 0.15, "recency": 0.1, "funder": 0.15},
        "Sample first": {"official": 0.2, "sample": 0.5, "recency": 0.15, "funder": 0.15},
        "Recent first": {"official": 0.2, "sample": 0.2, "recency": 0.45, "funder": 0.15},
    },
    "verdict": "Supported at 0.75 or more; partly supported from 0.25; cannot be told above -0.25; not supported at -0.25 or less",
    "scores": {
        "strength": {"exposure": 0.5, "ai_use": 0.5},
        "speed": {"ai_use_change": 0.5, "payroll_rel": 1 / 6, "openings_rel": 1 / 6, "hires_rel": 1 / 6},
        "proxy_quality": 0.5,
    },
}


def load_bls(cache):
    data, retrieved = {}, None
    for f in sorted(glob.glob(os.path.join(cache, "bls_*.json"))):
        j = json.load(open(f))
        retrieved = j.get("retrieved", retrieved)
        for s in j["Results"]["series"]:
            for r in s["data"]:
                p = r["period"]
                if (p.startswith("M") and p != "M13") or p.startswith("Q"):
                    try:
                        v = float(r["value"])
                    except ValueError:
                        continue
                    data.setdefault(s["seriesID"], {})[(int(r["year"]), int(p[1:]))] = v
    return data, retrieved


def annual(monthly, years=HISTORY):
    out = {}
    for y in years:
        vals = [v for (yy, _), v in monthly.items() if yy == y]
        out[y] = round(mean(vals), 3) if len(vals) == 12 else None
    return out


def last12(monthly, end=None):
    keys = sorted(monthly)
    if not keys:
        return None, None
    end = end or keys[-1]
    y, m = end
    want = [((y * 12 + m - 1 - i) // 12, (y * 12 + m - 1 - i) % 12 + 1) for i in range(12)]
    if not all(k in monthly for k in want):
        return None, end
    return mean(monthly[k] for k in want), end


def year_mean(monthly, y):
    vals = [v for (yy, _), v in monthly.items() if yy == y]
    return mean(vals) if len(vals) == 12 else None


def pay_row_text(change, end):
    """CES row of the pay claim. change: finite Python float or int, not bool (per cent);
    end: (year, month) of plain ints, month 1 to 12. Anything else is refused."""
    require(type(change) in (float, int) and math.isfinite(change), f"pay change must be a finite number, got {change!r}")
    require(type(end) is tuple and len(end) == 2 and all(type(x) is int for x in end) and 1 <= end[1] <= 12,
            f"pay end must be (year, month), got {end!r}")
    return (f"Private hourly pay {change:+.1f}% from the 2022 average to the 12 months to {mon(end)}. "
            "Pay data are by industry, not occupation, so they do not separate exposure groups.")


def mon(k):
    return "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()[k[1] - 1] + f" {k[0]}"


def day(iso):
    y, m, dd = iso.split("-")
    return f"{int(dd)} " + mon((int(y), int(m)))


def pct(a, b):
    return None if a is None or b in (None, 0) else round(100 * (a / b - 1), 2)


def combine(series, parts, minus=None):
    """Sum monthly payrolls of parts, less an optional series; month kept only if all present."""
    months = set.intersection(*(set(series.get(p, {})) for p in parts)) if parts else set()
    if minus:
        months &= set(series.get(minus, {}))
    return {k: sum(series[p][k] for p in parts) - (series[minus][k] if minus else 0) for k in months}


def parse_matrix(path):
    s = open(path, encoding="utf-8", errors="replace").read()
    rows = {}
    for tr in re.findall(r"<TR>(.*?)</TR>", s, re.S | re.I):
        cells = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<TD[^>]*>(.*?)</TD>", tr, re.S | re.I)]
        if len(cells) > 3 and cells[2] == "Line Item":
            try:
                rows[cells[1]] = float(cells[3].replace(",", ""))
            except ValueError:
                pass
    return rows


def exposure_of(occ, scores):
    matched = {k: v for k, v in occ.items() if k in scores}
    total, got = sum(occ.values()), sum(matched.values())
    if not got:
        return None
    return {
        "mean": round(sum(v * scores[k] for k, v in matched.items()) / got, 4),
        "zero_share": round(sum(v for k, v in matched.items() if scores[k] == 0) / got, 4),
        "coverage": round(got / total, 4),
        "employment_2025_thousands": round(total, 1),
    }


def btos_table(cache):
    rows = sheets(os.path.join(cache, "btos_sector.xlsx"))["Response Estimates"]
    hdr = rows[0]
    cols = [c for c in hdr if c not in "ABCDE"]
    out = {}
    for r in rows[1:]:
        if r.get("B") in ("7", "10") and r.get("E") in ("Yes", "Decreased"):
            vals = {}
            for c in cols:
                v = r.get(c)
                if v and v.endswith("%"):
                    vals[hdr[c]] = float(v[:-1])
            out[(r["A"], r["B"])] = vals
    dates = {}
    for r in sheets(os.path.join(cache, "btos_sector.xlsx"))["Collection and Reference Dates"][1:]:
        if r.get("D") and r.get("G") and r.get("H"):
            dates[r["D"]] = (float(r["G"]) + float(r["H"])) / 2  # Excel serial day of mid reference period
    return out, dates


def btos_national(cache):
    rows = sheets(os.path.join(cache, "btos_national.xlsx"))["Response Estimates"]
    hdr = rows[0]
    out = {}
    for r in rows[1:]:
        if r.get("A") in ("7", "9", "10") and r.get("E", "").endswith("%"):
            out[(r["A"], r["D"])] = (float(r["E"][:-1]), hdr["E"])
    return out


BTOS_CODE = {"31-33": "31", "44-45": "44", "48-49": "48"}


def btos_use(table, dates, code):
    vals = table.get((BTOS_CODE.get(code, code), "7"), {})
    periods = sorted(vals)
    if len(periods) < 8:
        return None
    first, last = periods[:4], periods[-4:]
    years = (mean(dates[p] for p in last) - mean(dates[p] for p in first)) / 365.25
    return {
        "latest": vals[periods[-1]], "latest_period": periods[-1],
        "first_mean": round(mean(vals[p] for p in first), 2), "last_mean": round(mean(vals[p] for p in last), 2),
        "first_periods": first, "last_periods": last,
        "change_pp_per_year": round((mean(vals[p] for p in last) - mean(vals[p] for p in first)) / years, 2),
    }


def minmax(values, invert=False):
    present = {k: v for k, v in values.items() if v is not None}
    if not present:
        return {k: None for k in values}
    lo, hi = min(present.values()), max(present.values())
    out = {}
    for k, v in values.items():
        if v is None:
            out[k] = None
        elif hi == lo:
            out[k] = 50.0
        else:
            x = 100 * (v - lo) / (hi - lo)
            out[k] = round(100 - x if invert else x, 1)
    return out


def score(normed, quality, weights):
    """Weighted mean over inputs present. Confidence = share of weight present, proxies at reduced quality."""
    have = {k: w for k, w in weights.items() if normed.get(k) is not None}
    total = sum(weights.values())
    if not have:
        return None, 0.0
    value = sum(normed[k] * w for k, w in have.items()) / sum(have.values())
    conf = sum(w * quality.get(k, 1.0) for k, w in have.items()) / total
    return round(value, 1), round(100 * conf)


def score_sectors(sectors, rules=RULES["scores"]):
    names = [s["name"] for s in sectors]
    ind = {k: {s["name"]: s["indicators"][k] for s in sectors} for k in ("exposure", "ai_use", "ai_use_change", "payroll_rel", "openings_rel", "hires_rel")}
    normed = {
        "exposure": minmax(ind["exposure"]), "ai_use": minmax(ind["ai_use"]),
        "ai_use_change": minmax(ind["ai_use_change"]),
        # A larger fall against all industries counts as faster change.
        "payroll_rel": minmax(ind["payroll_rel"], invert=True),
        "openings_rel": minmax(ind["openings_rel"], invert=True),
        "hires_rel": minmax(ind["hires_rel"], invert=True),
    }
    for s in sectors:
        n = {k: normed[k][s["name"]] for k in normed}
        q = {k: (1.0 if s["quality"].get(k, 1.0) >= 1 else rules["proxy_quality"]) for k in normed}
        st, cs = score(n, q, rules["strength"])
        sp, cp = score(n, q, rules["speed"])
        s["normalised"] = n
        s["strength"], s["strength_confidence"] = st, cs
        s["speed"], s["speed_confidence"] = sp, cp
        s["combined"] = None if st is None or sp is None else round((st + sp) / 2, 1)
        s["missing"] = [k for k in n if n[k] is None] + [k for k in ("market_value", "pay_rel") if s["indicators"].get(k) is None]
    ranked = sorted([s for s in sectors if s["combined"] is not None], key=lambda s: -s["combined"])
    for i, s in enumerate(ranked):
        s["rank"] = i + 1
    return sectors


def rate(source, rules=RULES["source_rating"]):
    o = rules["official"][source["official"]]
    n = source.get("n")
    smp = rules["sample_not_stated"] if n is None else next(v for t, v in rules["sample"] if n >= t)
    y, m = map(int, source["data_end"].split("-"))
    age = (CUTOFF[0] - y) * 12 + CUTOFF[1] - m
    rec = next(v for t, v in rules["recency_months"] if age <= t)
    f = rules["funder"][source["funder"]]
    return {"official": o, "sample": smp, "recency": rec, "funder": f, "age_months": age}


def verdict(items, weights, include_anthropic=False):
    use = [i for i in items if include_anthropic or i["source"] != "Anthropic"]
    num = den = 0.0
    for i in use:
        r = sum(weights[k] * i["rating"][k] for k in weights)
        num += r * i["stance"]
        den += r
    s = num / den if den else 0.0
    s = round(s, 2)
    label = ("Supported" if s >= 0.75 else "Partly supported" if s >= 0.25
             else "Cannot be told" if s > -0.25 else "Not supported")
    return s, label


def snap_history(cache):
    text = subprocess.run(["pdftotext", "-layout", os.path.join(cache, "snap_annual.pdf"), "-"], capture_output=True, text=True).stdout
    asof = re.search(r"Data as of ([A-Za-z]+ \d+, \d{4})", text)
    out = {}
    for m in re.finditer(r"^\s*(\d{4})\s+([\d,]+)\s+[\d.]+\s", text, re.M):
        out[int(m.group(1))] = float(m.group(2).replace(",", ""))
    return out, asof.group(1) if asof else None


def indeed(cache):
    agg = {}
    for r in csv.DictReader(open(os.path.join(cache, "indeed_aggregate.csv"))):
        if r["variable"] == "total postings":
            agg[r["date"]] = float(r["indeed_job_postings_index_SA"])
    sec = {}
    for r in csv.DictReader(open(os.path.join(cache, "indeed_sector.csv"))):
        if r["variable"] == "total postings":
            sec.setdefault(r["display_name"], {})[r["date"]] = float(r["indeed_job_postings_index"])
    last = max(agg)
    return {"date": last, "all": agg[last], "all_peak": max(agg.values()),
            "software": sec["Software Development"][max(sec["Software Development"])],
            "software_date": max(sec["Software Development"])}


def nyfed(cache):
    rows = {r["Major"]: r for r in csv.DictReader(open(os.path.join(cache, "nyfed_majors.csv")))}
    return {"cs": float(rows["Computer Science"]["Unemployment Rate"]), "all": float(rows["Overall"]["Unemployment Rate"])}


def build(cache):
    bls, retrieved = load_bls(cache)
    rec = json.load(open(RECORDED))
    scores_occ = {r["occ_code"]: float(r["observed_exposure"]) for r in csv.DictReader(open(os.path.join(cache, "job_exposure.csv")))}
    matrices = {os.path.basename(f)[7:-5]: parse_matrix(f) for f in glob.glob(os.path.join(cache, "matrix_*.html"))}
    btos, btos_dates = btos_table(cache)
    total_pay = bls[S.TOTAL["payroll"]]
    total_base = year_mean(total_pay, BASE_YEAR)
    total_last, total_end = last12(total_pay)
    total_change = pct(total_last, total_base)
    private_ahe = bls[S.TOTAL["private_pay"]]
    ahe_change_total = pct(last12(private_ahe)[0], year_mean(private_ahe, BASE_YEAR))
    jolts_change = {}
    for ind in S.JOLTS_INDUSTRIES:
        for el in ("JO", "HI"):
            m = bls.get(S.jolts(ind, el), {})
            jolts_change[(ind, el)] = pct(last12(m)[0], year_mean(m, BASE_YEAR))
    btos_nat = btos_national(cache)
    sectors = []
    for name, comps in S.SECTORS:
        comp_out, occ_total = [], {}
        monthly = {}
        ahe_num, ahe_den, ahe_missing = {}, {}, []
        weights = {}
        for code, label, ces, ahe, jind, bcode, mcode in comps:
            minus = S.MINUS.get(code)
            series = combine(bls, [ces], minus[0] if minus else None) if ces in bls else {}
            for k, v in series.items():
                monthly.setdefault(k, []).append(v)
            base = year_mean(series, 2025)
            weights[code] = base or 0
            if ahe in bls:
                for k, v in bls[ahe].items():
                    if k in series:
                        ahe_num[k] = ahe_num.get(k, 0) + v * series[k]
                        ahe_den[k] = ahe_den.get(k, 0) + series[k]
            else:
                ahe_missing.append(code)
            mcodes = mcode if isinstance(mcode, list) else [mcode]
            occ = {}
            for mc in mcodes:
                for o, e in matrices.get(mc, {}).items():
                    occ[o] = occ.get(o, 0) + e
            if minus:
                for o, e in matrices.get(minus[1], {}).items():
                    occ[o] = occ.get(o, 0) - e
            for o, e in occ.items():
                occ_total[o] = occ_total.get(o, 0) + e
            cexp = exposure_of(occ, scores_occ)
            comp_out.append({
                "naics": code, "name": label, "ces": ces, "ces_minus": minus[0] if minus else None,
                "ces_pay": ahe if ahe in bls else None, "jolts": jind, "jolts_name": S.JOLTS_INDUSTRIES[jind],
                "btos": bcode, "matrix": mcodes, "matrix_minus": minus[1] if minus else None,
                "payroll_2025": round(base, 1) if base else None,
                "exposure": None if cexp is None else round(100 * cexp["mean"], 1),
                "jolts_exact": jind[:2] == code[:2] and len(code) <= 5 and code[:2] in ("23", "52", "72", "51", "53"),
                "btos_exact": bcode == code,
            })
        n = len(comps)
        payroll = {k: sum(v) for k, v in monthly.items() if len(v) == n}
        hist = annual(payroll)
        p_last, p_end = last12(payroll)
        p_base = year_mean(payroll, BASE_YEAR)
        ahe_m = {k: ahe_num[k] / ahe_den[k] for k in ahe_num if ahe_den[k]}
        a_last = last12(ahe_m)[0] if len(ahe_missing) < n else None
        a_base = year_mean(ahe_m, BASE_YEAR) if len(ahe_missing) < n else None
        wsum = sum(weights.values()) or 1
        def weighted(fn):
            vals = [(weights[c["naics"]], fn(c)) for c in comp_out]
            vals = [(w, v) for w, v in vals if v is not None]
            return round(sum(w * v for w, v in vals) / sum(w for w, _ in vals), 2) if vals else None
        exact_share = lambda key: sum(weights[c["naics"]] for c in comp_out if c[key]) / wsum
        use = {c["btos"]: btos_use(btos, btos_dates, c["btos"]) for c in comp_out}
        expo = exposure_of(occ_total, scores_occ)
        ind = {
            "market_value": None,
            "payroll_latest": round(p_last, 1) if p_last else None,
            "payroll_change": pct(p_last, p_base),
            "payroll_rel": None if pct(p_last, p_base) is None else round(pct(p_last, p_base) - total_change, 2),
            "pay_latest": round(a_last, 2) if a_last else None,
            "pay_change": pct(a_last, a_base),
            "pay_rel": None if pct(a_last, a_base) is None else round(pct(a_last, a_base) - ahe_change_total, 2),
            "openings_rel": weighted(lambda c: None if jolts_change[(c["jolts"], "JO")] is None else jolts_change[(c["jolts"], "JO")] - jolts_change[("000000", "JO")]),
            "hires_rel": weighted(lambda c: None if jolts_change[(c["jolts"], "HI")] is None else jolts_change[(c["jolts"], "HI")] - jolts_change[("000000", "HI")]),
            "openings_change": weighted(lambda c: jolts_change[(c["jolts"], "JO")]),
            "hires_change": weighted(lambda c: jolts_change[(c["jolts"], "HI")]),
            "exposure": None if expo is None else round(100 * expo["mean"], 1),
            "ai_use": None if weighted(lambda c: use[c["btos"]]["latest"] if use[c["btos"]] else None) is None else round(weighted(lambda c: use[c["btos"]]["latest"] if use[c["btos"]] else None), 1),
            "ai_use_change": weighted(lambda c: use[c["btos"]]["change_pp_per_year"] if use[c["btos"]] else None),
        }
        quality = {"openings_rel": exact_share("jolts_exact"), "hires_rel": exact_share("jolts_exact"),
                   "ai_use": exact_share("btos_exact"), "ai_use_change": exact_share("btos_exact")}
        sectors.append({
            "name": name, "components": comp_out, "indicators": ind, "quality": quality,
            "exposure_detail": expo, "pay_missing_components": ahe_missing,
            "btos_detail": use,
            "history": {str(y): (round(v) if v is not None else None) for y, v in hist.items()},
            "latest_month": f"{p_end[0]}-{p_end[1]:02d}" if p_end else None,
        })
    score_sectors(sectors)

    # National check: Anthropic reports about 30% of workers with zero exposure.
    national = exposure_of(matrices["TE1000"], scores_occ)

    def cps(sid):
        m = bls[sid]
        last = max(m)
        return {"series": sid, "title": S.CPS.get(sid, sid), "history": {str(y): v for y, v in annual(m).items()},
                "latest": m[last], "latest_month": f"{last[0]}-{last[1]:02d}",
                "base_2022": round(year_mean(m, 2022), 1), "mean_2019": round(year_mean(m, 2019), 1)}

    snap, snap_asof = snap_history(cache)
    people = {k: cps(k) for k in ("LNS14000000", "LNS13327709", "LNU05026645", "LNU05026642", "LNS15026639", "LNS11300060", "LNS12032192")}
    people["SNAP"] = {"series": "USDA FNS SNAP annual summary", "title": "SNAP average monthly participation, fiscal year (thousands)",
                      "history": {str(y): snap.get(y) for y in HISTORY}, "latest": snap.get(2025), "latest_month": "FY2025",
                      "base_2022": snap.get(2022), "mean_2019": snap.get(2019), "as_of": snap_asof}

    # Claims: evidence from the series above.
    jo, ld = bls[S.jolts("000000", "JO")], bls[S.jolts("000000", "LD")]
    info_jo = bls[S.jolts("510000", "JO")]
    info_hi = bls[S.jolts("510000", "HI")]
    info = combine(bls, ["CES5051310001", "CES5051320001", "CES5051200001", "CES5051600001", "CES5051700001", "CES5051800001", "CES5051900001"])
    info_peak_k = max((k for k in info if k[0] >= 2022), key=lambda k: info[k])
    csd = bls["CES6054150001"]
    csd_peak_k = max((k for k in csd if k[0] >= 2022), key=lambda k: csd[k])
    prod = bls["PRS85006093"]
    pl = max(prod)
    yrs = (pl[0] + (pl[1] - 1) / 4) - 2022.75
    prod_after = round(100 * ((prod[pl] / prod[(2022, 4)]) ** (1 / yrs) - 1), 1)
    prod_before = round(100 * ((prod[(2022, 4)] / prod[(2019, 4)]) ** (1 / 3) - 1), 1)
    u = bls["LNS14000000"]
    ul = max(u)
    ind_ = indeed(cache)
    ny = nyfed(cache)
    sectors_by_use = sorted([s for s in sectors if s["indicators"]["ai_use"] is not None], key=lambda s: -s["indicators"]["ai_use"])
    last_jo = max(jo)
    src = {
        "CES": {"official": "official statistics", "funder": "public agency", "n": rec["samples"]["CES"]["n"]},
        "JOLTS": {"official": "official statistics", "funder": "public agency", "n": rec["samples"]["JOLTS"]["n"]},
        "CPS": {"official": "official statistics", "funder": "public agency", "n": rec["samples"]["CPS"]["n"]},
        "Productivity": {"official": "official statistics", "funder": "public agency", "n": rec["samples"]["CES"]["n"]},
        "BTOS": {"official": "official, experimental", "funder": "public agency", "n": None},
        "Indeed": {"official": "private", "funder": "private, no stake in AI", "n": None},
        "NY Fed": {"official": "public institution research", "funder": "public agency", "n": None},
        "Anthropic": {"official": "private", "funder": "sells AI"},
    }
    def item(source, stance, text, data_end, n=None, series=None, url=None):
        s = dict(src[source])
        if n is not None:
            s["n"] = n
        s["data_end"] = data_end
        return {"source": source, "stance": stance, "text": text, "data_end": data_end, "series": series, "url": url, "rating": rate(s), "n": s.get("n")}
    A = rec["anthropic"]
    def anth(key, n):
        return item("Anthropic", 1, A[key]["text"], A[key]["data_end"], n=n, url=A[key]["url"])
    btos_end = "2026-12"
    u_nov22 = u[(2022, 11)]
    claims = [
        {"id": "use", "claim": "AI use centres on computing, office and finance work.", "items": [
            anth("usage_ranking", 1000000),
            item("BTOS", 1, "Highest AI use: " + ", ".join(f"{s['name']} {s['indicators']['ai_use']:.1f}%" for s in sectors_by_use[:3]) + f"; lowest {sectors_by_use[-1]['name']} {sectors_by_use[-1]['indicators']['ai_use']:.1f}% of firms (Dec 2026).", btos_end, series="BTOS Sector.xlsx, question 7")]},
        {"id": "assist", "claim": "Most AI use helps staff rather than replaces them.", "items": [
            anth("augmented", 1000000),
            item("BTOS", 1, f"{rec['btos_supplement']['supplement_tasks']}% of AI users supplement staff tasks, {rec['btos_supplement']['replace_tasks']}% replace them; {btos_nat[('9', 'No change')][0]}% of AI-using firms saw no change in staff numbers.", btos_end, series="BTOS AI supplement Q3; National.xlsx question 9")]},
        {"id": "unemployment", "claim": "Unemployment has not risen faster for the workers most exposed to AI.", "items": [
            anth("unemployment", 60000),
            item("CPS", 0, f"Unemployment {u[ul]}% ({mon(ul)}) against {u_nov22}% in Nov 2022. National totals do not separate exposure groups.", f"{ul[0]}-{ul[1]:02d}", series="LNS14000000")]},
        {"id": "demand", "claim": "Overall demand for workers shows little AI effect so far.", "items": [
            anth("demand", 60000),
            item("JOLTS", 0.5, f"Openings {pct(last12(jo)[0], year_mean(jo, 2019)):+.1f}% and layoffs {pct(last12(ld)[0], year_mean(ld, 2019)):+.1f}% against 2019 (12 months to {mon(last_jo)}). Cannot isolate AI.", f"{last_jo[0]}-{last_jo[1]:02d}", series="JTS000000000000000JOL, JTS000000000000000LDL"),
            item("Indeed", 0.5, f"All postings {ind_['all']:.1f} on {day(ind_['date'])} (1 Feb 2020 = 100); peak {ind_['all_peak']:.1f}.", ind_["date"][:7], series="aggregate_job_postings_US.csv")]},
        {"id": "young", "claim": "Hiring into exposed jobs has slowed, most for young workers.", "items": [
            anth("young", 60000),
            item("JOLTS", 0.5, f"Information openings {jolts_change[('510000', 'JO')]:+.1f}% and hires {jolts_change[('510000', 'HI')]:+.1f}% against 2022. Industry, not age.", f"{last_jo[0]}-{last_jo[1]:02d}", series="JTS510000000000000JOL, JTS510000000000000HIL"),
            item("Indeed", 0.5, f"Software postings {ind_['software']:.1f} on {day(ind_['software_date'])} (1 Feb 2020 = 100).", ind_["software_date"][:7], series="job_postings_by_sector_US.csv"),
            item("NY Fed", 0.5, f"Recent computer science graduates {ny['cs']:.1f}% unemployed against {ny['all']:.1f}% for all recent graduates (2024 survey year).", "2024-12", series="college-labor-outcomes-by-major-data.csv")]},
        {"id": "hire_less", "claim": "Many firms hire less because of AI.", "items": [
            anth("hire_less", 58),
            item("BTOS", -1, f"{btos_nat[('10', 'Decreased')][0]}% of AI-using firms say AI cut new hires; {btos_nat[('10', 'Increased')][0]}% say it raised them.", btos_end, series="BTOS National.xlsx question 10")]},
        {"id": "headcount", "claim": "Headcount in AI-exposed industries has fallen since 2023.", "items": [
            anth("headcount", 119000),
            item("CES", 1, f"Information payrolls {pct(info[max(info)], info[info_peak_k]):+.1f}% from the {mon(info_peak_k)} peak; computer systems design {pct(csd[max(csd)], csd[csd_peak_k]):+.1f}% from {mon(csd_peak_k)} (to {mon(max(info))}).", f"{max(info)[0]}-{max(info)[1]:02d}", series="CES505131..CES505190 sum, CES6054150001")]},
        {"id": "pay", "claim": "Pay grows at similar rates for more and less exposed workers.", "items": [
            anth("pay", 60000),
            # Sector pay cannot separate workers by occupational exposure (Anthropic's test), so stance 0, as for unemployment.
            item("CES", 0, pay_row_text(ahe_change_total, max(private_ahe)), f"{max(private_ahe)[0]}-{max(private_ahe)[1]:02d}", series="CES0500000003")]},
        {"id": "productivity", "claim": "Productivity is rising, partly because of AI.", "items": [
            anth("productivity", 119000),
            item("Productivity", 0.5, f"Output per hour {prod_after}% a year since 2022 Q4 against {prod_before}% in 2019 Q4 to 2022 Q4. AI share not measured.", f"{pl[0]}-{pl[1] * 3:02d}", series="PRS85006093")]},
    ]
    for c in claims:
        c["verdicts"] = {}
        for wname, w in RULES["weights"].items():
            c["verdicts"][wname] = verdict(c["items"], w)
        c["verdicts"]["Base, Anthropic counted"] = verdict(c["items"], RULES["weights"]["Base"], include_anthropic=True)

    out = {
        "title": "Official series for the AI and work article",
        "retrieved": retrieved, "cutoff": "2026-12-31", "base_year": BASE_YEAR,
        "rules": RULES,
        "totals": {"payroll_change": total_change, "payroll_latest_month": f"{total_end[0]}-{total_end[1]:02d}",
                   "private_pay_change": ahe_change_total,
                   "openings_change": jolts_change[("000000", "JO")], "hires_change": jolts_change[("000000", "HI")]},
        "national_exposure": national,
        "sectors": sectors,
        "people": people,
        "dol_weekly": rec["dol_weekly"], "contractors": rec["contractors"], "ssdi": rec["ssdi"], "market_value": rec["market_value"],
        "claims": claims,
        "sources": {
            "bls_api": "https://api.bls.gov/publicAPI/v2/timeseries/data/",
            "bls_matrix": "https://data.bls.gov/projections/nationalMatrix?queryParams=TE1000&ioType=i",
            "btos_sector": "https://www.census.gov/hfp/btos/downloads/Sector.xlsx",
            "btos_national": "https://www.census.gov/hfp/btos/downloads/National.xlsx",
            "anthropic_exposure": "https://huggingface.co/datasets/Anthropic/EconomicIndex/blob/main/labor_market_impacts/2026_12/job_exposure.csv",
            "snap": "https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-annualsummary-12.pdf",
        },
    }
    if os.path.exists(os.path.join(cache, "DollarUS.xls")):
        # Market value (Damodaran, NYU Stern): shown beside the score, never part of it.
        import ai_work_market
        ai_work_market.apply(out, ai_work_market.market(cache))
    json.dump(out, open(OUT, "w"), indent=1)
    return out


if __name__ == "__main__":
    o = build(sys.argv[1])
    for s in sorted(o["sectors"], key=lambda s: s.get("rank", 99)):
        i = s["indicators"]
        print(f"{s.get('rank')} {s['name']:24} str {s['strength']} ({s['strength_confidence']}) spd {s['speed']} ({s['speed_confidence']}) exp {i['exposure']} use {i['ai_use']} d {i['ai_use_change']} pay {i['payroll_rel']} jo {i['openings_rel']} hi {i['hires_rel']} wage {i['pay_rel']}")
    print(o["national_exposure"], o["totals"])
    for c in o["claims"]:
        print(c["id"], c["verdicts"])
