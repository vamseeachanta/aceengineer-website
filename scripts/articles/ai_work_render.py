"""Write the data blocks of the AI and work article from docs/research/2027-work-trends/official-data.json.

  python3 scripts/articles/ai_work_render.py [--check]

Each block sits between <!-- data:NAME --> and <!-- /data:NAME --> in the article. --check exits 1
when the page differs from what the data file gives.
"""
import html, json, os, re, sys
from decimal import Decimal, ROUND_HALF_UP

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "docs/research/2027-work-trends/official-data.json")
PAGE = os.path.join(ROOT, "content/blog/where-engineering-and-trade-work-is-going-2027.html")
e = lambda s: html.escape(str(s), quote=True)
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def month(ym):
    y, m = ym.split("-")[:2]
    return f"{MONTHS[int(m) - 1]} {y}"


def num(v, unit="", signed=False, nd=1):
    if v is None:
        return '<span class="miss">Missing</span>'
    v = float(Decimal(str(v)).quantize(Decimal(1).scaleb(-nd), rounding=ROUND_HALF_UP))
    s = f"{v:+.{nd}f}" if signed else f"{v:,.{nd}f}"
    return s.replace("-", "−") + unit


def part(kind, data):
    return f'<script type="application/json" data-article-part="{kind}">\n{json.dumps(data, ensure_ascii=False)}\n</script>'


def ranked(d):
    return sorted(d["sectors"], key=lambda s: s.get("rank", 99))


def summary(d):
    r = ranked(d)
    and_ = lambda xs: ", ".join(xs[:-1]) + " and " + xs[-1]
    top = and_([s["name"].lower() for s in r[:3]])
    low = and_([s["name"].lower() for s in r[-3:]])
    c = {x["id"]: x for x in d["claims"]}
    hire = c["hire_less"]["items"][1]["text"].split("%")[0]
    fell = all(s["indicators"]["payroll_rel"] < 0 for s in r[:3])
    for key in ("exposure", "ai_use"):
        best = sorted(d["sectors"], key=lambda s: -(s["indicators"][key] or -1))[:3]
        if {s["name"] for s in best} != {s["name"] for s in r[:3]}:
            raise SystemExit(f"summary sentence no longer true for {key}")
    return (f'<p class="answer" id="summary-text">The question: where AI is changing U.S. work most, and whether official data back Anthropic’s reports. '
            f'By our score, AI reaches {top} most. Their tasks are the most exposed, their firms use AI most, and '
            + ('their payrolls grew less than all jobs since 2022. ' if fell else 'their payrolls moved mixed against all jobs since 2022. ') +
            f'{low[0].upper() + low[1:]} rank lowest. Official data agree that AI use is uneven and mostly helps staff. '
            f'They do not back Anthropic’s interview finding that many firms hire less: only {hire}% of AI-using firms say so. '
            f'Managers can use it to choose where to review hiring first. The scores are ours. They do not show that AI caused a change, and they are not a forecast or investment advice.</p>')


def summary_graphic(d):
    rows = []
    for s in ranked(d):
        vals = sorted(c["exposure"] for c in s["components"] if c["exposure"] is not None)
        if not vals:
            continue
        n = len(vals)
        med = vals[n // 2] if n % 2 else round((vals[n // 2 - 1] + vals[n // 2]) / 2, 1)
        rows.append({"label": f"{s['rank']}. {s['name']}", "low": vals[0], "median": med, "high": vals[-1],
                     "source": f"Anthropic exposure, BLS 2025 staffing, {n} {'industry' if n == 1 else 'industries'}", "year": 2025})
    return part("range", {"title": "Share of tasks exposed to AI, by sector in rank order (low to high across its industries, median ringed)", "unit": "%", "rows": rows})


REF = {"BTOS": 3, "CPS": 1, "JOLTS": 1, "CES": 1, "Productivity": 1, "Indeed": 8, "NY Fed": 9}
VERDICT_CLASS = {"Supported": "v-yes", "Partly supported": "v-part", "Cannot be told": "v-cant", "Not supported": "v-no"}


def claims_table(d):
    out = ['<div class="tablewrap"><table id="table-1"><caption>Table 1. Anthropic’s claims against other sources</caption>',
           '<thead><tr><th scope="col">Claim</th><th scope="col">Anthropic says</th><th scope="col">Other sources say</th><th scope="col">Verdict</th></tr></thead><tbody>']
    for c in d["claims"]:
        a = next(i for i in c["items"] if i["source"] == "Anthropic")
        others = "".join(f'<li><strong>{e(i["source"])}</strong> <a href="#ref-{REF[i["source"]]}">[{REF[i["source"]]}]</a> ({e(stance_word(i["stance"]))}): {e(i["text"])}</li>' for i in c["items"] if i["source"] != "Anthropic")
        score, label = c["verdicts"]["Base"]
        out.append(f'<tr id="claim-{c["id"]}"><th scope="row">{e(c["claim"])}</th><td data-label="Anthropic says">{e(a["text"])} <a href="{e(a["url"])}">Anthropic</a></td>'
                   f'<td data-label="Other sources say"><ul>{others}</ul></td>'
                   f'<td data-label="Verdict"><strong class="v {VERDICT_CLASS[label]}">{label}</strong> ({num(score, nd=2)})</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def stance_word(s):
    return {1: "agrees", 0.5: "consistent, cause not shown", 0: "cannot tell", -0.5: "partly disagrees", -1: "disagrees"}[s]


def ranking_table(d):
    out = ['<div class="tablewrap"><table id="table-2"><caption>Table 2. Sector ranking (our score, 0 to 100; not a forecast or investment advice)</caption>',
           '<thead><tr><th scope="col">Rank</th><th scope="col">Sector</th><th scope="col">How strongly</th><th scope="col">How fast</th><th scope="col">Market value (not scored)</th><th scope="col">Confidence</th><th scope="col">Missing</th></tr></thead><tbody>']
    names = {"exposure": "task exposure", "ai_use": "AI use", "ai_use_change": "AI use change", "payroll_rel": "payrolls",
             "openings_rel": "openings", "hires_rel": "hires", "market_value": "market value", "pay_rel": "pay"}
    for s in ranked(d):
        conf = min(s["strength_confidence"], s["speed_confidence"])
        miss = ", ".join(names[m] for m in s["missing"]) or "None"
        out.append(f'<tr><td data-label="Rank">{s["rank"]}</td><th scope="row"><a href="#history-{slug(s["name"])}">{e(s["name"])}</a></th>'
                   f'<td data-label="How strongly">{num(s["strength"], nd=0)}</td><td data-label="How fast">{num(s["speed"], nd=0)}</td>'
                   f'<td data-label="Market value (not scored)">{market_cell(d, s)}</td>'
                   f'<td data-label="Confidence">{conf}% ({level(conf)})</td><td data-label="Missing">{e(miss)}</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def tn(busd):
    return "$" + num(busd / 1000) + " tn"


def market_cell(d, s):
    """Market value in US$ trillion and share, with a bar scaled to the largest sector."""
    v = s["indicators"].get("market_value")
    if v is None:
        return num(None)
    mv = d["market_value"]
    top = max(mv["values"].values())
    width = float(Decimal(str(100 * v / top)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    return (f'<span class="mv-bar" aria-hidden="true"><span style="width:{width}%"></span></span>'
            f'{tn(v)} ({num(mv["shares"][s["name"]], "%")}) <a href="#ref-10">[10]</a>')


def market_mapping(d):
    mv = d["market_value"]
    if not mv.get("mapping"):
        return '<p><span class="miss">Missing</span>: no readable source gave market value by sector.</p>'
    out = [f'<p>Market value is the market capitalization of U.S. companies in Aswath Damodaran’s yearly industry file, dated {e(day(mv["file_date"]))} and retrieved {e(day(mv["retrieved"]))} <a href="#ref-10">[10]</a>. '
           f'His company list gives each firm a primary sector. Each of his industries goes to the sector most of its U.S. firms carry. '
           f'Where firms split, the counts are shown. The 11 sectors add up to his total of ${num(mv["total_busd"] / 1000)} trillion. '
           f'Market value is not part of the score: it says how large a sector is on the stock market, not how AI affects it.</p>',
           '<div class="tablewrap"><table id="table-b2"><caption>Table B2. Damodaran industries in each sector (market value, US$ billion)</caption>',
           '<thead><tr><th scope="col">Sector</th><th scope="col">Market value</th><th scope="col">Damodaran industries</th></tr></thead><tbody>']
    for s in ranked(d):
        items = []
        for m in mv["mapping"]:
            if m["sector"] != s["name"]:
                continue
            split = "" if not m["split"] else " (U.S. firms: " + ", ".join(f"{n} {k.lower()}" for k, n in m["split"].items()) + ")"
            items.append(f'{e(m["industry"])} {num(m["market_cap_musd"] / 1000, nd=0)}{e(split)}')
        out.append(f'<tr><th scope="row">{e(s["name"])}</th><td data-label="Market value">{num(mv["values"][s["name"]], nd=0)} ({num(mv["shares"][s["name"]], "%")})</td>'
                   f'<td data-label="Damodaran industries">{"; ".join(items)}</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def day(iso):
    y, m, dd = iso.split("-")
    return f"{int(dd)} {MONTHS[int(m) - 1]} {y}"


def level(c):
    return "high" if c >= 80 else "medium" if c >= 60 else "low"


def slug(s):
    return re.sub(r"[^a-z]+", "-", s.lower()).strip("-")


def industry_history(d):
    out = []
    for s in ranked(d):
        i = s["indicators"]
        out.append(f'<details class="fold" id="history-{slug(s["name"])}"><summary>{s["rank"]}. {e(s["name"])}: payroll jobs 2006 to 2025, '
                   f'{num(i["payroll_change"], "%", True)} since 2022 against {num(d["totals"]["payroll_change"], "%", True)} for all jobs</summary>')
        out.append(part("history", {"title": f"{s['name']}: payroll jobs, yearly average (thousands, BLS CES)", "unit": "thousand",
                                    "values": {k: v for k, v in s["history"].items()}}))
        out.append(f'<p class="fignote">Sum of {", ".join(c["ces"] + (" less " + c["ces_minus"] if c["ces_minus"] else "") for c in s["components"])}. '
                   f'Yearly averages of seasonally adjusted months; 2026 is left out until its year is complete.</p></details>')
    return "\n".join(out)


PEOPLE = [
    ("LNS13327709", "Broad rate (U-6)", "%", "Unemployed plus marginally attached and part-time workers who want full-time work.", "Workers in a worse job than they want, if they work full time."),
    ("LNU05026645", "Discouraged workers", " thousand", "People who want a job and stopped looking because they think none is available.", "People who gave up for other reasons; not seasonally adjusted."),
    ("LNU05026642", "Marginally attached", " thousand", "People who want a job, looked in the past year but not the past four weeks.", "People who have not looked for over a year."),
    ("LNS15026639", "Outside the labor force, want a job", " thousand", "People outside the labor force who say they want a job now.", "Why they are outside; it mixes students, carers, the ill and the discouraged."),
    ("LNS11300060", "Participation, ages 25 to 54", "%", "Share of prime-age people working or looking.", "People who left for study, care or illness are not separated."),
    ("LNS12032192", "Self-employed, unincorporated", " thousand", "People whose main job is their own unincorporated business (the monthly proxy for contractors).", "Most independent contractors: BLS measured them only in 1995 to 2005, 2017 and 2023."),
    ("SNAP", "Food assistance (SNAP)", " thousand", "Average monthly people receiving SNAP, by fiscal year.", "Eligibility rules and benefit changes move it as much as jobs do."),
]


def people_table(d):
    out = ['<div class="tablewrap"><table id="table-3"><caption>Table 3. People the headline rate leaves out</caption>',
           '<thead><tr><th scope="col">Measure</th><th scope="col">What it measures</th><th scope="col">What it misses</th><th scope="col">Latest against 2022</th><th scope="col">What moves it</th></tr></thead><tbody>']
    for sid, name, unit, what, miss in PEOPLE:
        p = d["people"][sid]
        out.append(f'<tr><th scope="row"><a href="#people-{slug(name)}">{e(name)}</a></th><td data-label="What it measures">{e(what)}</td><td data-label="What it misses">{e(miss)}</td>'
                   f'<td data-label="Latest against 2022">{num(p["latest"], unit, nd=1)} ({e(p["latest_month"] if p["latest_month"].startswith("FY") else month(p["latest_month"]))}) against {num(p["base_2022"], unit, nd=1)}</td>'
                   f'<td data-label="What moves it">{e(moves(p["history"]))} No series here separates AI.</td></tr>')
    dol = d["dol_weekly"]
    out.append(f'<tr><th scope="row">Unemployment insurance</th><td data-label="What it measures">People claiming state unemployment benefits (insured unemployment).</td>'
               f'<td data-label="What it misses">People without a claim: the self-employed, new entrants and those whose benefits ended.</td>'
               f'<td data-label="Latest against 2022">{dol["insured_unemployment_sa"] / 1000:,.0f} thousand (week to {e(dol["week_ending"])}) against {dol["insured_unemployment_sa_prior_year"] / 1000:,.0f} thousand a year earlier</td>'
               f'<td data-label="What moves it">Layoffs and benefit rules. The yearly series could not be read; no chart.</td></tr>')
    out.append('<tr><th scope="row">Disability insurance (SSDI)</th><td data-label="What it measures">Disabled workers receiving Social Security benefits.</td>'
               '<td data-label="What misses">People waiting for a decision.</td><td data-label="Latest against 2022"><span class="miss">Missing</span>: the SSA and FRED pages could not be read.</td>'
               '<td data-label="What moves it">Age of the population and approval rules.</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out).replace('data-label="What misses"', 'data-label="What it misses"')


def moves(h):
    vals = {int(y): v for y, v in h.items() if v is not None}
    hi, lo = max(vals, key=vals.get), min(vals, key=vals.get)
    when = " after the 2008–09 recession" if 2009 <= hi <= 2013 else " in the 2020 pandemic" if hi in (2020, 2021) else ""
    return f"Highest in {hi}{when}, lowest in {lo}."


def peak_years(h):
    vals = {int(y): v for y, v in h.items() if v is not None}
    ys = sorted(vals)
    peaks = [y for y in ys if (y - 1 not in vals or vals[y] >= vals[y - 1]) and (y + 1 not in vals or vals[y] >= vals[y + 1])]
    peaks = sorted(peaks, key=lambda y: -vals[y])[:2]
    return " and ".join(str(y) for y in sorted(peaks))


def people_charts(d):
    out = []
    for sid, name, unit, _, _ in PEOPLE:
        p = d["people"][sid]
        src = "USDA FNS" if sid == "SNAP" else f"BLS CPS {sid}"
        out.append(f'<details class="fold" id="people-{slug(name)}"><summary>{e(name)}, 2006 to 2025</summary>')
        out.append(part("history", {"title": f"{name}: yearly average ({unit.strip() or '%'}, {src})", "unit": unit.strip() or "%", "values": p["history"]}))
        out.append("</details>")
    c = d["contractors"]["surveys"]
    out.append(f'<p class="fignote">Independent contractors, BLS supplement: {c[0]["share_of_employment"]}% of employment in {c[0]["survey"]}, '
               f'{c[1]["share_of_employment"]}% ({c[1]["count_thousands"] / 1000:.1f} million) in {c[1]["survey"]} <a href="#ref-5">[5]</a>. Two points are too few for a chart.</p>')
    return "\n".join(out)


def appendix_ratings(d):
    r = d["rules"]["source_rating"]
    out = ['<div class="tablewrap"><table id="table-a1"><caption>Table A1. Rating of each piece of evidence (0 to 1)</caption>',
           '<thead><tr><th scope="col">Claim</th><th scope="col">Source</th><th scope="col">Official</th><th scope="col">Sample</th><th scope="col">Recency</th><th scope="col">Funder</th><th scope="col">Stance</th></tr></thead><tbody>']
    for c in d["claims"]:
        for i in c["items"]:
            x = i["rating"]
            n = "not stated" if i["n"] is None else f'{i["n"]:,}'
            out.append(f'<tr><td data-label="Claim"><a href="#claim-{c["id"]}">{e(c["id"])}</a></td><th scope="row">{e(i["source"])}</th><td data-label="Official">{x["official"]}</td>'
                       f'<td data-label="Sample">{x["sample"]} (n {n})</td><td data-label="Recency">{x["recency"]} ({x["age_months"]} months)</td>'
                       f'<td data-label="Funder">{x["funder"]}</td><td data-label="Stance">{num(i["stance"], signed=True)}</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def appendix_sensitivity(d):
    names = list(d["claims"][0]["verdicts"])
    w = d["rules"]["weights"]
    out = ['<div class="tablewrap"><table id="table-a2"><caption>Table A2. Verdicts under other weights</caption><thead><tr><th scope="col">Claim</th>']
    for n in names:
        ws = w.get(n, w["Base"])
        out.append(f'<th scope="col">{e(n)}<br><small>{ws["official"]}/{ws["sample"]}/{ws["recency"]}/{ws["funder"]}</small></th>')
    out.append("</tr></thead><tbody>")
    for c in d["claims"]:
        base = c["verdicts"]["Base"][1]
        cells = []
        for n in names:
            s, l = c["verdicts"][n]
            mark = "" if l == base else " <strong>(changes)</strong>"
            cells.append(f'<td data-label="{e(n)}">{l} ({num(s, nd=2)}){mark}</td>')
        out.append(f'<tr><th scope="row">{e(c["claim"])}</th>{"".join(cells)}</tr>')
    out.append("</tbody></table></div>")
    changed = [c for c in d["claims"] if len({v[1] for v in c["verdicts"].values()}) > 1]
    out.append(f'<p>Weights under each heading: official, sample, recency, funder. Changing the weights changes no verdict, because the sources for each claim point the same way. '
               f'Counting Anthropic’s own evidence changes {len(changed)} of {len(d["claims"])}.</p>')
    return "\n".join(out)


def appendix_mapping(d):
    out = ['<div class="tablewrap"><table id="table-b1"><caption>Table B1. Stock market sectors mapped to labor statistics industries</caption>',
           '<thead><tr><th scope="col">Sector</th><th scope="col">NAICS industry</th><th scope="col">BLS payroll series</th><th scope="col">JOLTS industry</th><th scope="col">Census BTOS sector</th><th scope="col">Projections matrix</th></tr></thead><tbody>']
    for s in d["sectors"]:
        for c in s["components"]:
            ces = c["ces"] + (f' less {c["ces_minus"]}' if c["ces_minus"] else "")
            mat = ", ".join(c["matrix"]) + (f' less {c["matrix_minus"]}' if c["matrix_minus"] else "")
            out.append(f'<tr><th scope="row">{e(s["name"])}</th><td data-label="NAICS industry">{e(c["naics"])} {e(c["name"])}</td><td data-label="BLS payroll series">{e(ces)}</td>'
                       f'<td data-label="JOLTS industry">{e(c["jolts_name"])}{"" if c["jolts_exact"] else " (broader)"}</td>'
                       f'<td data-label="Census BTOS sector">{e(c["btos"])}{"" if c["btos_exact"] else " (broader)"}</td><td data-label="Projections matrix">{e(mat)}</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def appendix_matrix(d):
    t = d["totals"]
    out = ['<div class="tablewrap"><table id="table-c1"><caption>Table C1. Industry matrix: all inputs (changes from the 2022 average to the latest 12 months)</caption>',
           '<thead><tr><th scope="col">Sector</th><th scope="col">Market value</th><th scope="col">Payroll jobs (thousand)</th><th scope="col">Task exposure</th>'
           '<th scope="col">Openings</th><th scope="col">Hires</th><th scope="col">Payrolls</th><th scope="col">Hourly pay</th><th scope="col">Firms using AI</th><th scope="col">AI use change</th></tr></thead><tbody>']
    for s in ranked(d):
        i = s["indicators"]
        rel = lambda k, a: f'{num(i[a], "%", True)} ({num(i[k], " pt", True)} against all)'
        out.append(f'<tr><th scope="row">{e(s["name"])}</th><td data-label="Market value">{num(None) if i.get("market_value") is None else tn(i["market_value"])}</td>'
                   f'<td data-label="Payroll jobs">{num(i["payroll_latest"], nd=0)}</td><td data-label="Task exposure">{num(i["exposure"], "%")}</td>'
                   f'<td data-label="Openings">{rel("openings_rel", "openings_change")}</td><td data-label="Hires">{rel("hires_rel", "hires_change")}</td>'
                   f'<td data-label="Payrolls">{rel("payroll_rel", "payroll_change")}</td><td data-label="Hourly pay">{rel("pay_rel", "pay_change")}</td>'
                   f'<td data-label="Firms using AI">{num(i["ai_use"], "%")}</td><td data-label="AI use change">{num(i["ai_use_change"], " pt a year", True)}</td></tr>')
    out.append(f'<tr><th scope="row">All industries</th><td data-label="Market value">{"—" if not d["market_value"].get("total_busd") else tn(d["market_value"]["total_busd"])}</td><td data-label="Payroll jobs">—</td><td data-label="Task exposure">{num(100 * d["national_exposure"]["mean"], "%")}</td>'
               f'<td data-label="Openings">{num(t["openings_change"], "%", True)}</td><td data-label="Hires">{num(t["hires_change"], "%", True)}</td>'
               f'<td data-label="Payrolls">{num(t["payroll_change"], "%", True)}</td><td data-label="Hourly pay">{num(t["private_pay_change"], "%", True)}</td><td data-label="Firms using AI">—</td><td data-label="AI use change">—</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def appendix_scores(d):
    out = ['<div class="tablewrap"><table id="table-d1"><caption>Table D1. Inputs scaled 0 to 100 across the 11 sectors, with the scores</caption>',
           '<thead><tr><th scope="col">Sector</th><th scope="col">Exposure</th><th scope="col">AI use</th><th scope="col">AI use change</th><th scope="col">Payrolls (fall)</th><th scope="col">Openings (fall)</th><th scope="col">Hires (fall)</th><th scope="col">Strength</th><th scope="col">Speed</th><th scope="col">Rank score</th></tr></thead><tbody>']
    for s in ranked(d):
        n = s["normalised"]
        cells = "".join(f'<td data-label="{k}">{num(n[k], nd=0)}</td>' for k in ("exposure", "ai_use", "ai_use_change", "payroll_rel", "openings_rel", "hires_rel"))
        out.append(f'<tr><th scope="row">{e(s["name"])}</th>{cells}<td data-label="Strength">{num(s["strength"])} ({s["strength_confidence"]}%)</td>'
                   f'<td data-label="Speed">{num(s["speed"])} ({s["speed_confidence"]}%)</td><td data-label="Rank score">{num(s["combined"])}</td></tr>')
    out.append("</tbody></table></div>")
    return "\n".join(out)


def appendix_series(d):
    ids = sorted({c["ces"] for s in d["sectors"] for c in s["components"]} | {c["ces_pay"] for s in d["sectors"] for c in s["components"] if c["ces_pay"]}
                 | {c["ces_minus"] for s in d["sectors"] for c in s["components"] if c["ces_minus"]})
    jolts = sorted({f'JTS{c["jolts"]}000000000{x}L' for s in d["sectors"] for c in s["components"] for x in ("JO", "HI")} | {"JTS000000000000000JOL", "JTS000000000000000HIL", "JTS000000000000000LDL"})
    cps = [p["series"] for k, p in d["people"].items() if k != "SNAP"] + ["LNS14000000"]
    return (f'<p>Retrieved {e(d["retrieved"])} from the BLS API <a href="#ref-1">[1]</a>: payrolls and pay (CES) {e(", ".join(ids))}, CES0000000001, CES0500000003; '
            f'JOLTS {e(", ".join(jolts))}; CPS {e(", ".join(sorted(set(cps))))}; productivity PRS85006093. '
            f'Each series opens at data.bls.gov/timeseries/ followed by its code. Staffing by industry: BLS Employment Projections matrix, 2025 <a href="#ref-2">[2]</a>. '
            f'AI use: Census BTOS question 7, periods {e(first_period(d))} to 202625 <a href="#ref-3">[3]</a>. SNAP: USDA FNS annual summary, data as of {e(d["people"]["SNAP"]["as_of"])} <a href="#ref-6">[6]</a>.</p>')


def first_period(d):
    ps = [v["first_periods"][0] for s in d["sectors"] for v in s["btos_detail"].values() if v]
    return min(ps)


BLOCKS = {
    "summary": summary, "summary-graphic": summary_graphic, "claims": claims_table, "ranking": ranking_table,
    "industry-history": industry_history, "people-table": people_table, "people-charts": people_charts,
    "ratings": appendix_ratings, "sensitivity": appendix_sensitivity, "mapping": appendix_mapping, "market-mapping": market_mapping,
    "matrix": appendix_matrix, "scores": appendix_scores, "series": appendix_series,
}


def render(page, d):
    for name, fn in BLOCKS.items():
        pat = re.compile(rf"(<!-- data:{name} -->\n)(?:.*?\n)?(<!-- /data:{name} -->)", re.S)
        if not pat.search(page):
            raise SystemExit(f"marker missing: {name}")
        body = fn(d)
        page = pat.sub(lambda m: m.group(1) + body + "\n" + m.group(2), page)
    return page


if __name__ == "__main__":
    d = json.load(open(DATA))
    page = open(PAGE).read()
    new = render(page, d)
    if "--check" in sys.argv:
        sys.exit(0 if new == page else "page differs from the data file; run ai_work_render.py")
    open(PAGE, "w").write(new)
