"""Campus figures of the AI data centers series, drawn from the public campus table.

Rewrites Tables A7a and B6 and four figures: the campus map and sponsor bars (Figures 2
and 3 of Part 4), the cost per MW dots (Figure 2 of Part 5) and the stage bars
(Figure B1 of Appendix B). Run from the repository root:

    uv run --no-project python scripts/articles/ai_data_center_campus_figures.py

Everything is drawn from ai_data_center_campuses.json beside this file. Its
capacity, basis, stage and cost per MW come from the worldenergydata campus table;
its sponsor group, labels and map positions are set by hand. Rebuild the table values with

    uv run --no-project python scripts/articles/ai_data_center_campus_figures.py \
        --refresh ../worldenergydata

Use the campus CSV and source register at CAMPUS_REV below. Refresh
ai_data_center_infographics.py first with the same table for the cost comparison.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOG = ROOT / "content/blog"
CAMPUSES = Path(__file__).with_name("ai_data_center_campuses.json")
INPUTS = Path(__file__).with_name("ai_data_center_inputs.json")
CAMPUS_CSV = "data/modules/cost/curated/megaprojects_data_center_campuses.csv"
SOURCES_CSV = CAMPUS_CSV.replace(".csv", "_sources.csv")
CAMPUS_REV = "2d20e15c9fa73fa907bbecab5934bfc7f36cf35b"
SOURCE_ROOT = f"https://github.com/vamseeachanta/worldenergydata/blob/{CAMPUS_REV}"
# A row number only identifies evidence in the exact file used for the link.
DIGESTS = {
    CAMPUS_CSV: "01d3b8e566bb1d5591784bb3cf8d9a0cc890718a8d084a411e9372e16ae37747",
    SOURCES_CSV: "2d97dfc5ef1afa304a01cb992ffd77446f9b248ed8ea8650702ab49b38650bc9",
}
PART_4 = "ai-data-center-campus-map-stages-and-sponsors.html"
PART_5 = "ai-data-center-announcement-cost-check.html"
APPENDIX_A = "ai-data-center-appendix-a-cost-method-sources.html"
APPENDIX_B = "ai-data-center-appendix-b-campus-tables.html"

INK, MUTED, GRID = "#1d2733", "#49616d", "#dfe6ea"
STAGE_WORDS = {
    "pre_fid": "pre-FID", "sanctioned": "sanctioned", "under_construction": "under construction",
    "partially_operating": "partly operating", "operating": "operating", "paused": "paused", "cancelled": "cancelled",
}
BASIS_WORDS = {"IT": "IT load", "facility": "facility or grid supply", "generation": "power generation",
               "unspecified": "basis not established", None: "not established"}
# Map marks: fill, opacity with and without a stated capacity, outline, dash.
MAP_STYLE = {
    "operating": ("#4a2c00", "0.9", "0.9", "#a16207", ""),
    "under_construction": ("#2a6fdb", "0.4", "0.4", "#2a6fdb", ""),
    "sanctioned": ("#0d9488", "0.12", "0.15", "#0d9488", ""),
    "pre_fid": ("#c2410c", "0.0", "0.15", "#c2410c", "4 3"),
    "paused": ("#8a9aa3", "0.0", "0.15", "#8a9aa3", "1.5 2.5"),
}
MAP_STYLE["partially_operating"] = MAP_STYLE["operating"]
MAP_STYLE["cancelled"] = MAP_STYLE["paused"]
WHO_STAGES = [
    ("operating or partly operating", ("operating", "partially_operating"), "#4a2c00"),
    ("under construction", ("under_construction",), "#2a6fdb"),
    ("sanctioned", ("sanctioned",), "url(#who-san)"),
    ("pre-FID", ("pre_fid",), "url(#who-pre)"),
    ("paused or cancelled", ("paused", "cancelled"), "url(#who-stop)"),
]
STAGE_BARS = [
    ("Pre-FID", "pre_fid", "#c2410c"), ("Sanctioned", "sanctioned", "#0d9488"),
    ("Under construction", "under_construction", "#2a6fdb"), ("Partly operating", "partially_operating", "#a16207"),
    ("Operating", "operating", "#a16207"), ("Paused", "paused", "#8a9aa3"), ("Cancelled", "cancelled", "#8a9aa3"),
]


def source_rows(root: Path, name: str):
    path = root / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGESTS[name]:
        raise SystemExit(f"Expected {name} at worldenergydata {CAMPUS_REV} for the source links")
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            yield reader.line_num, row


def refresh(worldenergydata: Path) -> None:
    campuses = json.loads(CAMPUSES.read_text(encoding="utf-8"))
    table = {r["CAMPUS_ID"]: (line, r) for line, r in source_rows(worldenergydata, CAMPUS_CSV)
             if r["RECORD_TYPE"] == "campus"}
    evidence = {}
    for line, source in source_rows(worldenergydata, SOURCES_CSV):
        if source["ACCESS_RESULT"] == "opened" and source["QUOTE"]:
            for field in source["SUPPORTS"].split(";"):
                evidence[source["CAMPUS_ID"], field] = line
    if set(table) != {c["id"] for c in campuses}:
        raise SystemExit("the campus table has new or removed campuses: give each a group, label and position first")
    for c in campuses:
        c["row"], row = table[c["id"]]
        if "panel" not in c:
            c["label"] = row["CAMPUS"]
        c["mw"] = float(row["PLANNED_CAPACITY_MW"]) if row["PLANNED_CAPACITY_MW"] else None
        c["basis"] = row["CAPACITY_BASIS"] or None
        c["stage"] = row["STATUS"]
        if (row["PLANNED_CAPACITY_MW"] if c["basis"] == "IT" else "") != row["IT_MW"]:
            raise SystemExit(f"Check IT load for {c['id']}")
        if c["mw"]:
            field = "PLANNED_CAPACITY_MW" if c["basis"] == "unspecified" else "CAPACITY_BASIS"
            c["mw_source"] = evidence[c["id"], field]
        if "cost_label" in c:
            c["budget_usd_mm"] = float(row["ANNOUNCED_CAPEX_MM"])
            c["budget_source"] = evidence[c["id"], "ANNOUNCED_CAPEX_MM"]
            c["usd_mm_per_mw"] = float(row["COST_PER_MW_MM"])
    lines = ",\n".join("  " + json.dumps(c, ensure_ascii=False) for c in campuses)
    CAMPUSES.write_text(f"[\n{lines}\n]\n", encoding="utf-8")


def total(campuses: list[dict], *stages: str) -> float:
    return sum(c["mw"] or 0 for c in campuses if not stages or c["stage"] in stages)


def gw(mw: float) -> str:
    """GW to one decimal, halves rounded up."""
    return f"{mw / 1000 + 1e-9:.1f}"


def figure(html: str, ident: str, edit) -> str:
    """Apply edit() to the one SVG with this id."""
    start = html.index(f'id="{ident}"')
    end = html.index("</svg>", start)
    return html[:start] + edit(html[start:end]) + html[end:]


def swap(svg: str, pattern: str, new: str) -> str:
    svg, hits = re.subn(pattern, lambda _: new, svg, flags=re.S)
    if hits != 1:
        raise SystemExit(f"expected one match, found {hits}: {pattern}")
    return svg


def draw_map(svg: str, campuses: list[dict]) -> str:
    svg = swap(svg, r'(?<=<text x="474" y="55" font-size="13" fill="#1d2733">)[^<]+', "MW not established")
    placed = [c for c in campuses if "panel" in c]
    ranked = sorted((c for c in placed if c["mw"]), key=lambda c: (-c["mw"], c["id"]))
    numbered = re.findall(r"(?<=[:;] )\d+ (.*?), ([\d,]+) MW, ([^;.]*)", svg[: svg.index("</desc>")])
    current = {(c["label"], f"{c['mw']:,.0f}", STAGE_WORDS[c["stage"]]) for c in ranked[:20]}
    if set(numbered) != current:
        raise SystemExit("the 20 largest campuses changed: renumber the map and Table B2")
    for panel in "ab":
        marks = []
        for c in [c for c in ranked if c["panel"] == panel]:
            fill, opacity, _, edge, dash = MAP_STYLE[c["stage"]]
            basis = BASIS_WORDS[c["basis"]]
            dashes = f' stroke-dasharray="{dash}"' if dash else ""
            marks.append(
                f'<circle cx="{c["x"]:.1f}" cy="{c["y"]:.1f}" r="{max(3.2, 0.25 * math.sqrt(c["mw"])):.1f}" fill="{fill}" '
                f'fill-opacity="{opacity}" stroke="{edge}" stroke-width="1.8"{dashes}><title>{escape(c["label"], False)}: '
                f'{format_mw(c["mw"])} MW ({basis}), {STAGE_WORDS[c["stage"]]}</title></circle>')
        for c in sorted((c for c in placed if not c["mw"] and c["panel"] == panel), key=lambda c: c["id"]):
            fill, _, opacity, edge, _ = MAP_STYLE[c["stage"]]
            x, y = c["x"], c["y"]
            marks.append(
                f'<polygon points="{x:.1f},{y - 4.2:.1f} {x + 4.2:.1f},{y:.1f} {x:.1f},{y + 4.2:.1f} {x - 4.2:.1f},{y:.1f}" '
                f'fill="{fill}" fill-opacity="{opacity}" stroke="{edge}" stroke-width="1.6"><title>{escape(c["label"], False)}: '
                f'capacity not established, {STAGE_WORDS[c["stage"]]}</title></polygon>')
        head, body = svg.split(f'<g clip-path="url(#fig-map-c{panel})">', 1)
        body = swap(body, r'(?:<(circle|polygon) [^>]*><title>[^<]*</title></\1>\n)+(?=<text [^>]*class="lbl">'
                    + ("1<" if panel == "a" else "6<") + ")", "\n".join(marks) + "\n")
        svg = f'{head}<g clip-path="url(#fig-map-c{panel})">{body}'
    return svg


def draw_who(svg: str, campuses: list[dict]) -> str:
    groups = {name: [c for c in campuses if c["group"] == name] for name in {c["group"] for c in campuses}}
    k, rows, words = 328 / 70 / 1000, [], []
    for i, (name, members) in enumerate(sorted(groups.items(), key=lambda g: -total(g[1]))):
        x, y, parts = 262.0, 56 + 40 * i, []
        rows += [f'<text x="252" y="{y + 12}" font-size="13.5" fill="{INK}" text-anchor="end">{escape(name)}</text>',
                 f'<text x="252" y="{y + 28}" font-size="12" fill="{MUTED}" text-anchor="end">{len(members)} campuses</text>']
        for stage, keys, fill in WHO_STAGES:
            mw = total(members, *keys)
            if mw:
                rows.append(f'<rect x="{x:.1f}" y="{y}" width="{max(1, mw * k - 2):.1f}" height="22" fill="{fill}">'
                            f"<title>{escape(name)}, {stage}: {format_mw(mw)} MW</title></rect>")
                parts.append(f"{stage} {gw(mw)} GW")
                x += mw * k
        rows.append(f'<text x="{x + 4:.1f}" y="{y + 16}" font-size="13" fill="{INK}">{gw(total(members))}</text>')
        words.append(f"{name}, {len(members)} campuses, {gw(total(members))} GW: " + ", ".join(parts))
    svg = swap(svg, r"(?<=Stacked horizontal bars in GW\. ).*?(?=</desc>)", "; ".join(words) + ".")
    return swap(svg, r'(?<=Stated capacity, GW \(bases mixed\)</text>\n).*\Z', "\n".join(rows) + "\n")


def ranked_costs(campuses: list[dict]) -> list[dict]:
    return sorted((c for c in campuses if "cost_label" in c), key=lambda c: c["usd_mm_per_mw"])


def draw_cost(svg: str, campuses: list[dict]) -> str:
    rc = json.loads(INPUTS.read_text(encoding="utf-8"))["reference_class"]
    dots = ranked_costs(campuses)
    x = lambda v: 250 + v * 350 / 55
    lo, mid, hi = (f"{rc[q]:.1f}" for q in ("p25", "median", "p75"))
    words = "; ".join(f"{c['cost_label']} {c['usd_mm_per_mw']:.1f} ({STAGE_WORDS[c['stage']]})" for c in dots)
    svg = swap(svg, r"(?<=open diamonds pre-FID\. ).*?(?=</desc>)",
               f"{words}. Median {mid}, 25th percentile {lo}, 75th {hi}.")
    dash = ' stroke-width="1.2" stroke-dasharray="4 3"/>'
    svg = swap(svg, r'(?:<line [^>]*stroke="#1d2733"[^>]*/>\n){3}', "".join(
        f'<line x1="{x(rc[q]):.1f}" x2="{x(rc[q]):.1f}" y1="70" y2="494" stroke="{INK}"{end}\n'
        for q, end in (("p25", dash), ("median", ' stroke-width="2"/>'), ("p75", dash))))
    svg = swap(svg, r"(?<=median USD )[\d.]+", mid)
    svg = swap(svg, r"(?<=>)[\d.]+ and [\d.]+\. n = \d+ campuses", f"{lo} and {hi}. n = {rc['n']} campuses")
    rows = []
    for i, c in enumerate(dots):
        y, cx = 84.0 + 22 * i, round(x(c["usd_mm_per_mw"]), 1)
        name, value = escape(c["cost_label"]), f"{c['usd_mm_per_mw']:.1f}"
        title = f"<title>{name}: USD {value} million per MW, {STAGE_WORDS[c['stage']]}</title>"
        rows.append(f'<text x="242" y="{y + 4:.0f}" font-size="12.5" fill="{INK}" text-anchor="end">{name}</text>')
        if c["stage"] == "pre_fid":
            rows.append(f'<polygon points="{cx:.1f},{y - 6} {cx + 6:.1f},{y} {cx:.1f},{y + 6} {cx - 6:.1f},{y}" fill="#fff" '
                        f'stroke="#c2410c" stroke-width="2.2">{title}</polygon>')
        else:
            rows.append(f'<circle cx="{cx:.1f}" cy="{y}" r="5" fill="#2a6fdb" stroke="#fff" stroke-width="1.5">{title}</circle>')
        rows.append(f'<text x="{cx + 9:.1f}" y="{y + 4:.0f}" font-size="12" fill="{INK}" paint-order="stroke" stroke="#fff" '
                    f'stroke-width="3">{value}</text>')
    return swap(svg, r'(?<=pre-FID \(open diamond\)</text>\n).*?(?=<text x="425" y="536")', "\n".join(rows) + "\n")


def draw_stages(svg: str, campuses: list[dict]) -> str:
    svg = swap(svg, r'(?<=text-anchor="middle">)Stated capacity, GW [^<]+',
               "Stated capacity, GW (IT load, facility, generation or basis not established)")
    rows, words, k = [], [], 340 / 90 / 1000
    for i, (name, stage, fill) in enumerate(STAGE_BARS):
        members = [c for c in campuses if c["stage"] == stage]
        mw, sized, y = total(members), sum(1 for c in members if c["mw"]), 52 + 36 * i
        words.append(f"{name}: {gw(mw)} GW from {sized} of {len(members)} campuses")
        rows += [f'<text x="150" y="{y + 14}" font-size="14" fill="{INK}" text-anchor="end">{name}</text>',
                 f'<rect x="160" y="{y}" width="{mw * k:.1f}" height="22" rx="4" fill="{fill}"><title>{name}: {format_mw(mw)} MW '
                 f"stated by {sized} of {len(members)} campuses</title></rect>"]
        if mw * k > 300:
            rows.append(f'<text x="{152 + mw * k:.1f}" y="{y + 16}" font-size="13" font-weight="600" fill="#fff" '
                        f'text-anchor="end">{gw(mw)} GW</text>')
        else:
            rows.append(f'<text x="{166 + mw * k:.1f}" y="{y + 16}" font-size="13" fill="{INK}">{gw(mw)} GW</text>')
        rows.append(f'<text x="514" y="{y + 16}" font-size="13" fill="{INK}">{len(members)} ({sized})</text>')
    svg = swap(svg, r"(?<=Horizontal bar chart\. ).*?(?=</desc>)", "; ".join(words) + ".")
    return swap(svg, r"(?<=Campuses \(with MW\)</text>\n).*\Z", "\n".join(rows) + "\n")


def link(file: str, line: int, text: str) -> str:
    return f'<a href="{SOURCE_ROOT}/{file}?plain=1#L{line}">{escape(text)}</a>'


def format_mw(mw: float) -> str:
    return f"{mw:,.2f}".rstrip("0").rstrip(".")


def capacity(c: dict) -> str:
    if c["mw"] is None:
        return "not established"
    return link(SOURCES_CSV, c["mw_source"], format_mw(c["mw"]))


def campus_rows(campuses: list[dict]) -> str:
    order = list(BASIS_WORDS)
    rows = []
    for c in sorted(campuses, key=lambda c: (order.index(c["basis"]), -(c["mw"] or 0), c["id"])):
        name = link(CAMPUS_CSV, c["row"], c["label"])
        rows.append(f'<tr id="campus-{c["id"]}"><th scope="row">{name}</th><td>{capacity(c)}</td>'
                    f'<td>{BASIS_WORDS[c["basis"]]}</td><td>{STAGE_WORDS[c["stage"]]}</td></tr>')
    return "\n".join(rows)


def cost_rows(campuses: list[dict]) -> str:
    dots = ranked_costs(campuses)
    rows = []
    for rank, c in enumerate(dots, 1):
        name = link(CAMPUS_CSV, c["row"], c["cost_label"])
        budget = link(SOURCES_CSV, c["budget_source"], f"{c['budget_usd_mm']:,.0f}")
        rows.append(f'<tr id="cost-{c["id"]}"><td>{rank}</td><th scope="row">{name}</th><td>{budget}</td>'
                    f'<td>{capacity(c)}</td><td>{BASIS_WORDS[c["basis"]]}</td>'
                    f'<td>{c["usd_mm_per_mw"]:.2f}</td></tr>')
    return "\n".join(rows)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--refresh", type=Path, metavar="WORLDENERGYDATA", help="re-read the campus table first")
    args = parser.parse_args()
    if args.refresh:
        refresh(args.refresh)
    campuses = json.loads(CAMPUSES.read_text(encoding="utf-8"))
    inputs = json.loads(INPUTS.read_text(encoding="utf-8"))
    rates = {c["id"]: c["usd_mm_per_mw"] for c in campuses if "cost_label" in c}
    if rates != inputs["compared"] or len(rates) != inputs["reference_class"]["n"]:
        raise SystemExit("Check cost labels and rates against the cost tool's selected rows")
    for page, ident, render in ((APPENDIX_A, "table-a7a", cost_rows), (APPENDIX_B, "table-b6", campus_rows)):
        path = BLOG / page
        html = path.read_text(encoding="utf-8")
        pattern = rf'(?<=<!-- {ident}:start -->\n).*?(?=<!-- {ident}:end -->)'
        path.write_text(swap(html, pattern, render(campuses) + "\n"), encoding="utf-8")
        print(f"{ident}: {page}")
    for page, ident, draw in ((PART_4, "fig-map", draw_map), (PART_4, "fig-who", draw_who),
                              (PART_5, "fig-rc", draw_cost), (APPENDIX_B, "fig-stage", draw_stages)):
        path = BLOG / page
        html = path.read_text(encoding="utf-8")
        path.write_text(figure(html, ident, lambda svg: draw(svg, campuses)), encoding="utf-8")
        print(f"{ident}: {page}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
