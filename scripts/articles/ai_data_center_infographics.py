"""Infographics for the AI data centers series, Parts 1 to 5 (one per part).

Writes assets/articles/ai-data-centers/part-<n>.svg and inlines the same SVG in
the page of that part, between the <!-- infographic:start --> and
<!-- infographic:end --> markers.

Run from the repository root:

    uv run --no-project python scripts/articles/ai_data_center_infographics.py

Every computed number comes from ai_data_center_inputs.json beside this file.
Rebuild that file from the public code and data with

    uv run --no-project python scripts/articles/ai_data_center_infographics.py \
        --refresh --digitalmodel ../digitalmodel --worldenergydata ../worldenergydata

which runs digitalmodel.power.datacenter.campus_cost on the worldenergydata
campus table and adds up the stated capacity by stage. The equipment lead times
in LEAD_TIMES are published figures; each carries its reference number in the
source list of Appendix A.

The drawings are 400 units wide with no text below 12 units, so they read on a
phone, and every mark is told apart by tone, hatching or outline, not by hue.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INPUTS = Path(__file__).with_name("ai_data_center_inputs.json")
SVG_DIR = ROOT / "assets/articles/ai-data-centers"
PAGES = {
    1: "ai-data-center-megaproject-cost-and-constraints.html",
    2: "ai-data-center-cost-per-gigawatt.html",
    3: "ai-data-center-power-and-long-lead-equipment.html",
    4: "ai-data-center-campus-map-stages-and-sponsors.html",
    5: "ai-data-center-announcement-cost-check.html",
}
CAMPUS_CSV = "data/modules/cost/curated/megaprojects_data_center_campuses.csv"
STAGES = {
    "building": ("under_construction",),
    "running": ("operating", "partially_operating"),
    "sanctioned": ("sanctioned",),
    "pre_fid": ("pre_fid",),
    "stopped": ("paused", "cancelled"),
}

# (item, low weeks, high weeks, label, reference numbers). Years are 52 weeks.
LEAD_TIMES = [
    ("Grid connection", 52, 208, "1 to 2 years; over 4 in primary markets", "[6], [1]"),
    ("Gas turbines", 156, 156, "about 3 years", "[44]"),
    ("Step-up transformers", 143, 143, "143 weeks", "[43]"),
    ("Power transformers", 128, 128, "128 weeks", "[43]"),
    ("MV switchgear", 44, 44, "44 weeks", "[43]"),
    ("Backup generators", 30, 38, "30 to 38 weeks", "[5]"),
    ("UPS and batteries", 28, 36, "28 to 36 weeks", "[5]"),
]

INK, MUTED, GRID = "#1d2733", "#49616d", "#d5dde5"
NAVY, TINT, PAPER = "#0b3d5c", "#eef4f8", "#ffffff"
W = 400


def refresh(digitalmodel: Path, worldenergydata: Path) -> dict:
    sys.path.insert(0, str(digitalmodel / "src"))
    from digitalmodel.power.datacenter import campus_cost

    table = worldenergydata / CAMPUS_CSV
    result = campus_cost.run(table, 1000.0)
    with table.open(newline="", encoding="utf-8") as handle:
        sites = [r for r in csv.DictReader(handle) if r["RECORD_TYPE"] == "campus"]
    stages = {}
    for key, names in STAGES.items():
        rows = [r for r in sites if r["STATUS"] in names]
        sized = [float(r["PLANNED_CAPACITY_MW"]) for r in rows if r["PLANNED_CAPACITY_MW"]]
        stages[key] = {"campuses": len(rows), "with_mw": len(sized), "mw": sum(sized)}
    rc = result["reference_class"]
    return {
        "campuses": len(sites),
        "stages": stages,
        "bottom_up_usd_bn": {
            case: {k: round(v[f"{k}_mm"] / 1000, 2) for k in ("facility", "it", "base", "total")}
            for case, v in result["bottom_up"].items()
        },
        "peak_draw_gw": {c: v["peak_draw_mw"] / 1000 for c, v in result["bottom_up"].items()},
        "reference_class": {k: round(rc[k], 2) for k in ("n", "min", "p25", "median", "p75", "max")},
        "reference_class_total_usd_bn": {
            c: round(v["total_mm"] / 1000, 1) for c, v in result["reference_class_estimate"].items()
        },
    }


def num(value: float, places: int = 1) -> str:
    text = f"{value:.{places}f}"
    return text.rstrip("0").rstrip(".") if "." in text else text


class Svg:
    def __init__(self, part: int, title: str, desc: str, height: int):
        self.id = f"ig-{part}"
        self.h = height
        self.parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" id="{self.id}" class="chart" viewBox="0 0 {W} {height}" '
            f'role="img" aria-labelledby="{self.id}-t" aria-describedby="{self.id}-d" '
            'font-family="Segoe UI,Arial,sans-serif">',
            f'<title id="{self.id}-t">{escape(title)}</title>',
            f'<desc id="{self.id}-d">{escape(desc)}</desc>',
            f'<defs><pattern id="{self.id}-h" width="7" height="7" patternUnits="userSpaceOnUse" '
            f'patternTransform="rotate(45)"><rect width="7" height="7" fill="#cfe3ee"/>'
            f'<line x1="0" y1="0" x2="0" y2="7" stroke="{NAVY}" stroke-width="2"/></pattern></defs>',
            f'<rect width="{W}" height="{height}" fill="{PAPER}"/>',
        ]

    @property
    def hatch(self) -> str:
        return f"url(#{self.id}-h)"

    def text(self, x, y, s, size=13, weight=400, fill=INK, anchor="start"):
        self.parts.append(
            f'<text x="{x:g}" y="{y:g}" font-size="{size}" font-weight="{weight}" fill="{fill}" '
            f'text-anchor="{anchor}">{escape(s)}</text>'
        )

    def rect(self, x, y, w, h, fill, stroke="none", sw=1.5, dash=""):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.parts.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{sw}"{extra}/>'
        )

    def line(self, x1, y1, x2, y2, stroke=MUTED, sw=1.5, dash=""):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.parts.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" '
            f'stroke-width="{sw}"{extra}/>'
        )

    def step(self, y, n, heading):
        """Numbered section heading; a chevron links it to the step above."""
        if n > 1:
            self.parts.append(f'<path d="M188 {y - 30} l12 9 l12 -9" fill="none" stroke="{NAVY}" stroke-width="3"/>')
        self.parts.append(f'<circle cx="27" cy="{y}" r="13" fill="{NAVY}"/>')
        self.text(27, y + 5, str(n), 14, 700, PAPER, "middle")
        self.text(48, y + 5, heading, 15, 700, NAVY)

    def done(self) -> str:
        return "\n".join(self.parts + ["</svg>"])


def part_1(d: dict) -> str:
    c, lo, hi = (d["bottom_up_usd_bn"][k] for k in ("central", "low", "high"))
    draw, st = d["peak_draw_gw"], d["stages"]
    total = sum(s["mw"] for s in st.values()) / 1000
    live = (st["building"]["mw"] + st["running"]["mw"]) / 1000
    s = Svg(1, "Figure 1. One gigawatt of AI in four numbers",
            f"Four linked steps. 1: a campus with 1 GW of IT load costs about USD {num(c['base'])} billion, "
            f"USD {num(c['facility'])} billion for the facility and USD {num(c['it'])} billion for IT equipment, band "
            f"USD {num(lo['base'])} to {num(hi['base'])} billion. 2: it draws {num(draw['low'], 2)} to {num(draw['high'])} GW at full load. "
            "3: the power equipment sets the date: transformers 128 weeks, gas turbines about 3 years, a grid "
            f"connection over 4 years in primary markets. 4: of {total:.0f} GW announced, {live:.0f} GW is being built or running.", 600)
    s.text(14, 28, "One gigawatt of AI in four numbers", 19, 700, NAVY)

    s.step(58, 1, "It costs about USD 45 billion")
    x0, full = 14, 372
    fac = full * c["facility"] / c["base"]
    s.rect(x0, 80, fac, 46, s.hatch, NAVY)
    s.rect(x0 + fac, 80, full - fac, 46, NAVY, NAVY)
    s.rect(x0 + fac / 2 - 22, 91, 44, 24, PAPER)
    s.text(x0 + fac / 2, 109, num(c["facility"]), 17, 700, INK, "middle")
    s.text(x0 + fac + (full - fac) / 2, 109, num(c["it"]), 17, 700, PAPER, "middle")
    s.text(x0, 144, "Facility", 13, 600)
    s.text(x0 + fac, 144, "IT equipment", 13, 600)
    s.text(x0, 162, f"USD billion. Band for the total: {num(lo['base'])} to {num(hi['base'], 0)}", 13, 400, MUTED)

    s.step(208, 2, f"It draws {num(draw['low'], 2)} to {num(draw['high'])} GW")
    k = full / draw["high"]
    s.rect(x0, 230, k, 26, NAVY, NAVY)
    s.rect(x0 + k, 230, k * (draw["low"] - 1), 26, s.hatch, NAVY)
    s.rect(x0 + k * draw["low"], 230, k * (draw["high"] - draw["low"]), 26, PAPER, NAVY, dash="5 4")
    s.text(x0 + k / 2, 248, "1 GW of IT load", 13, 700, PAPER, "middle")
    s.text(x0 + full, 274, "cooling and losses, low to high", 13, 400, MUTED, "end")

    s.step(320, 3, "The power equipment sets the date")
    k = 232 / 208
    for i, (name, weeks, label) in enumerate(
        [("Transformers", 128, "128 weeks"), ("Gas turbines", 156, "about 3 years"),
         ("Grid, primary markets", 208, "over 4 years")]):
        y = 342 + i * 28
        s.text(x0, y + 15, name, 13, 600)
        s.rect(154, y, weeks * k, 20, NAVY if i < 2 else s.hatch, NAVY)
        if i < 2:
            s.text(162, y + 15, label, 13, 700, PAPER)
        else:
            s.rect(162, y + 1.5, 88, 17, PAPER)
            s.text(166, y + 15, label, 13, 700)

    s.step(468, 4, f"Only {live:.0f} of {total:.0f} GW is being built or running")
    k = full / total
    widths = [("running", NAVY, ""), ("building", s.hatch, ""), ("sanctioned", "#b9c7d0", ""),
              ("pre_fid", PAPER, "5 4"), ("stopped", "#e3e8eb", "")]
    x = x0
    for key, fill, dash in widths:
        w = k * st[key]["mw"] / 1000
        s.rect(x, 490, w, 30, fill, NAVY, dash=dash)
        x += w
    live_x = x0 + k * live
    s.line(x0, 528, live_x, 528, NAVY, 2)
    s.text(x0, 545, f"{live:.0f} GW", 14, 700)
    pre_x = live_x + k * st["sanctioned"]["mw"] / 1000
    s.text(live_x + 8, 545, f"{st['sanctioned']['mw'] / 1000:.0f} GW", 14, 700)
    s.text(pre_x + 40, 545, f"{st['pre_fid']['mw'] / 1000:.0f} GW", 14, 700)
    s.text(x0, 562, "building", 12.5, 400, MUTED)
    s.text(x0, 577, "or running", 12.5, 400, MUTED)
    s.text(live_x + 8, 562, "committed", 12.5, 400, MUTED)
    s.text(pre_x + 40, 562, "announced or proposed only", 12.5, 400, MUTED)
    s.text(x0 + full, 593, f"The last {st['stopped']['mw'] / 1000:.0f} GW is paused or cancelled.", 12, 400, MUTED, "end")
    return s.done()


def part_2(d: dict) -> str:
    b = d["bottom_up_usd_bn"]
    s = Svg(2, "Figure 1. The two estimates behind one campus budget",
            "Low, central and high budget of a campus with 1 GW of IT load, in USD billion. "
            + " ".join(f"{k.capitalize()}: facility {num(v['facility'])}, IT equipment {num(v['it'])}, total {num(v['base'])}."
                       for k, v in b.items())
            + f" With its own gas plant and a one-year slip the high case reaches {num(b['high']['total'])}.", 420)
    s.text(14, 28, "Two estimates behind one budget", 19, 700, NAVY)
    s.text(14, 48, "Campus with 1 GW of IT load, USD billion", 13, 400, MUTED)
    s.rect(14, 62, 20, 14, s.hatch, NAVY)
    s.text(40, 74, "Facility", 13, 600)
    s.rect(110, 62, 20, 14, NAVY, NAVY)
    s.text(136, 74, "IT equipment", 13, 600)
    s.rect(236, 62, 20, 14, PAPER, NAVY, dash="5 4")
    s.text(262, 74, "Gas plant and delay", 13, 600)
    k = 330 / 75
    for i, case in enumerate(("low", "central", "high")):
        v, y = b[case], 96 + i * 84
        s.text(14, y + 12, {"low": "Low", "central": "Central", "high": "High"}[case], 14, 700)
        w1, w2 = k * v["facility"], k * v["it"]
        s.rect(14, y + 20, w1, 40, s.hatch, NAVY)
        s.rect(14 + w1, y + 20, w2, 40, NAVY, NAVY)
        s.rect(14 + w1 / 2 - 18, y + 29, 36, 22, PAPER)
        s.text(14 + w1 / 2, y + 45, num(v["facility"]), 14, 700, INK, "middle")
        s.text(14 + w1 + w2 / 2, y + 45, num(v["it"]), 15, 700, PAPER, "middle")
        end = 14 + w1 + w2
        if v["total"] > v["base"] + 0.01:
            extra = k * (v["total"] - v["base"])
            s.rect(end, y + 20, extra, 40, PAPER, NAVY, dash="5 4")
            s.text(386, y + 12, f"{num(v['base'])}; with gas plant and delay {num(v['total'])}", 14, 700, INK, "end")
        else:
            s.text(end + 8, y + 46, num(v["base"]), 17, 700)
    s.line(14, 352, 386, 352, GRID)
    s.text(14, 374, "IT equipment is two thirds of the central case.", 14, 700)
    s.text(14, 393, "Its rate moves the total by USD 20 billion;", 13)
    s.text(14, 410, "the facility rate moves it by USD 13.3 billion.", 13)
    return s.done()


def part_3(d: dict) -> str:
    s = Svg(3, "Figure 1. How long the power equipment takes",
            "Bar chart of reported waits from order or request. "
            + " ".join(f"{n}: {label} {ref}." for n, _, _, label, ref in LEAD_TIMES), 470)
    s.text(14, 28, "How long the power equipment takes", 19, 700, NAVY)
    s.text(14, 48, "Reported wait from request or order to delivery, years", 13, 400, MUTED)
    x0, k = 18, 350 / 4.3
    top, bottom = 62, 432
    for yr in range(5):
        x = x0 + yr * k
        s.line(x, top, x, bottom, GRID, 1)
        s.text(x, bottom + 17, str(yr), 13, 400, MUTED, "middle")
    for i, (name, lo, hi, label, ref) in enumerate(LEAD_TIMES):
        y = 66 + i * 52
        s.text(x0 + 4, y + 13, name, 14, 700)
        tw = 8 + 7.6 * len(name)
        s.text(x0 + tw + 4, y + 13, f"{label}", 12.5, 400, MUTED)
        a, z = lo / 52 * k, hi / 52 * k
        s.rect(x0, y + 20, a, 18, NAVY, NAVY)
        if hi > lo:
            s.rect(x0 + a, y + 20, z - a, 18, s.hatch, NAVY)
        if name == "Grid connection":
            s.parts.append(f'<path d="M{x0 + z + 3:.1f} {y + 22} l10 7 l-10 7" fill="none" stroke="{NAVY}" stroke-width="3"/>')
    s.text(14, 464, "Solid: reported average or low end. Hatched: up to the high end.", 12, 400, MUTED)
    return s.done()


def part_4(d: dict) -> str:
    st = d["stages"]
    total = sum(v["mw"] for v in st.values()) / 1000
    order = [("running", "Running, at least in part"), ("building", "Under construction"),
             ("sanctioned", "Committed, not yet building"), ("pre_fid", "Announced or proposed only"),
             ("stopped", "Paused or cancelled")]
    counts = {k: round(st[k]["mw"] / 1000) for k, _ in order}
    s = Svg(4, f"Figure 1. The {total:.0f} GW of announced AI campuses, one square per gigawatt",
            "Each square is 1 GW of stated capacity. "
            + " ".join(f"{label}: {num(st[k]['mw'] / 1000)} GW, {st[k]['campuses']} campuses." for k, label in order), 474)
    s.text(14, 28, f"{total:.0f} GW announced: how much is real?", 19, 700, NAVY)
    s.text(14, 48, "One square is 1 GW of stated capacity", 13, 400, MUTED)

    def cell(key, x, y, a=17):
        if key == "running":
            s.rect(x, y, a, a, NAVY, NAVY)
        elif key == "building":
            s.rect(x, y, a, a, s.hatch, NAVY)
        elif key == "sanctioned":
            s.rect(x, y, a, a, "#b9c7d0", NAVY)
        elif key == "pre_fid":
            s.rect(x, y, a, a, PAPER, NAVY, 1.2, "3 2.5")
        else:
            s.rect(x, y, a, a, PAPER, MUTED, 1.2)
            s.line(x + 3, y + 3, x + a - 3, y + a - 3, MUTED)
            s.line(x + a - 3, y + 3, x + 3, y + a - 3, MUTED)

    cells = [k for k, _ in order for _ in range(counts[k])]
    cols, pitch = 17, 22
    for i, key in enumerate(cells):
        cell(key, 14 + (i % cols) * pitch, 62 + (i // cols) * pitch)
    y = 62 + -(-len(cells) // cols) * pitch + 22
    s.text(386, y, "GW", 12.5, 700, MUTED, "end")
    s.text(330, y, "Campuses", 12.5, 700, MUTED, "end")
    for k, label in order:
        y += 26
        cell(k, 14, y - 13)
        s.text(40, y, label, 14, 600)
        s.text(330, y, str(st[k]["campuses"]), 14, 400, INK, "end")
        s.text(386, y, num(st[k]["mw"] / 1000), 14, 700, INK, "end")
    live = (st["running"]["mw"] + st["building"]["mw"]) / 1000
    sized = sum(v["with_mw"] for v in st.values())
    s.line(14, y + 14, 386, y + 14, GRID)
    s.text(14, y + 36, f"Building or running: {live:.0f} GW, about a quarter.", 14, 700)
    s.text(14, y + 55, f"{sized} of the {d['campuses']} campuses state a capacity.", 13, 400, MUTED)
    return s.done()


def part_5(d: dict) -> str:
    rc, b = d["reference_class"], d["bottom_up_usd_bn"]
    s = Svg(5, "Figure 1. Where an announced budget should fall, USD million per MW",
            f"Scale from 0 to 70 USD million per MW. Middle half of {rc['n']} announced budgets: {num(rc['p25'])} to "
            f"{num(rc['p75'])}, median {num(rc['median'])}. Facility estimate {num(b['low']['facility'])} to "
            f"{num(b['high']['facility'])}. Whole campus with IT equipment {num(b['low']['base'])} to "
            f"{num(b['high']['base'])}. Below: three questions to ask of an announcement.", 448)
    s.text(14, 28, "Is the announced budget plausible?", 19, 700, NAVY)
    s.text(14, 48, "Divide the budget by the megawatts: USD million per MW", 13, 400, MUTED)
    x0, k = 18, 364 / 70
    for v in range(0, 71, 10):
        x = x0 + v * k
        s.line(x, 60, x, 232, GRID, 1)
        s.text(x, 249, str(v), 13, 400, MUTED, "middle")
    rows = [
        (f"{rc['n']} announced budgets, middle half", rc["p25"], rc["p75"], NAVY),
        ("Facility only, estimate", b["low"]["facility"], b["high"]["facility"], s.hatch),
        ("Facility plus IT equipment, estimate", b["low"]["base"], b["high"]["base"], "#b9c7d0"),
    ]
    for i, (label, lo, hi, fill) in enumerate(rows):
        y = 66 + i * 56
        s.text(x0 + 4, y + 13, label, 13.5, 700)
        s.rect(x0 + lo * k, y + 20, (hi - lo) * k, 20, fill, NAVY)
        right = i < 2
        s.text(x0 + hi * k + 7 if right else x0 + lo * k - 7, y + 35,
               f"{num(lo)} to {num(hi)}", 13.5, 400, INK, "start" if right else "end")
    xm = x0 + rc["median"] * k
    s.line(xm, 83, xm, 109, PAPER, 3)
    s.text(x0 + rc["p75"] * k + 92, 101, f"median {num(rc['median'])}", 13.5, 700)
    s.text(14, 286, "Three questions to ask", 16, 700, NAVY)
    steps = [
        ("Does the budget include the IT equipment?", "It adds USD 20 to 40 million per MW."),
        ("Which megawatts are stated?", "IT load, grid supply and power plant differ."),
        ("What stage is the campus at?", "Lease, financing or works count; plans do not."),
    ]
    for i, (q, a) in enumerate(steps):
        y = 316 + i * 52
        s.parts.append(f'<circle cx="29" cy="{y}" r="14" fill="{NAVY}"/>')
        s.text(29, y + 5, str(i + 1), 15, 700, PAPER, "middle")
        s.text(54, y - 1, q, 14, 700)
        s.text(54, y + 17, a, 13)
    return s.done()


BUILDERS = {1: part_1, 2: part_2, 3: part_3, 4: part_4, 5: part_5}
MARK = re.compile(r"(<!-- infographic:start -->\n).*?(\n<!-- infographic:end -->)", re.S)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--refresh", action="store_true", help="rebuild the inputs from the two public repositories")
    parser.add_argument("--digitalmodel", type=Path, default=ROOT.parent / "digitalmodel")
    parser.add_argument("--worldenergydata", type=Path, default=ROOT.parent / "worldenergydata")
    args = parser.parse_args()
    if args.refresh:
        data = refresh(args.digitalmodel, args.worldenergydata)
        INPUTS.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    data = json.loads(INPUTS.read_text(encoding="utf-8"))
    SVG_DIR.mkdir(parents=True, exist_ok=True)
    for part, build in BUILDERS.items():
        svg = build(data)
        (SVG_DIR / f"part-{part}.svg").write_text(svg + "\n", encoding="utf-8")
        page = ROOT / "content/blog" / PAGES[part]
        html = page.read_text(encoding="utf-8")
        html, hits = MARK.subn(lambda m: m.group(1) + svg + m.group(2), html)
        if hits != 1:
            raise SystemExit(f"{page.name}: expected one infographic slot, found {hits}")
        page.write_text(html, encoding="utf-8")
        print(f"part {part}: {page.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
