"""Infographics for the AI data centers series, Parts 1 to 5 (one per part).

Writes assets/articles/ai-data-centers/part-<n>.svg and inlines the same SVG in
the page of that part, between the <!-- infographic:start --> and
<!-- infographic:end --> markers.

Run from the repository root:

    uv run --no-project python scripts/articles/ai_data_center_infographics.py

It also draws the NPV and IRR figures (Figure 2 of Part 1, Figures A1 and A2 of
Appendix A) and writes the result tables of Appendix A8, between the
<!-- slot:<name>:start --> and <!-- slot:<name>:end --> markers.

Every computed number comes from ai_data_center_inputs.json and
ai_data_center_economics.json beside this file. Rebuild both from the public code and data with

    uv run --no-project python scripts/articles/ai_data_center_infographics.py \
        --refresh --digitalmodel ../digitalmodel --worldenergydata ../worldenergydata

which runs digitalmodel.power.datacenter.campus_cost on the worldenergydata
campus table, adds up the stated capacity by stage, and runs
digitalmodel.power.datacenter.campus_economics on the worldenergydata input table. The equipment lead times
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
ECONOMICS = Path(__file__).with_name("ai_data_center_economics.json")
ECONOMICS_CSV = "data/modules/cost/curated/ai_campus_economics_inputs.csv"
LNG_DATA = ROOT / "assets/articles/lng-export-terminals-megaproject-cost-and-constraints/data"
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
    ("MV switchgear", 44, 48, "44 to 48 weeks", "[43], [5]"),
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


def refresh_economics(digitalmodel: Path, worldenergydata: Path) -> dict:
    sys.path.insert(0, str(digitalmodel / "src"))
    from digitalmodel.power.datacenter import campus_economics

    inputs = campus_economics.load_inputs(worldenergydata / ECONOMICS_CSV)
    # The comparison uses the same rounded median as the LNG payback article.
    lng = json.loads((LNG_DATA / "lng_export_economics.json").read_text(encoding="utf-8"))
    inputs["lng_capex_mm"] = lng["inputs"]["plant"]["capex_usd"]["value"] / 1e6
    result = campus_economics.run(inputs)
    del result["irr_by_revenue"]
    # Six decimals keep the file stable between machines.
    result = json.loads(json.dumps(result), parse_float=lambda v: round(float(v), 6))
    return {"inputs": inputs, **result}


def num(value: float, places: int = 1) -> str:
    text = f"{value:.{places}f}"
    return text.rstrip("0").rstrip(".") if "." in text else text


class Svg:
    def __init__(self, part: int | str, title: str, desc: str, height: int):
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


def signed(value: float, places: int = 1) -> str:
    """Fixed decimals with a true minus sign."""
    text = f"{abs(value):.{places}f}"
    return ("\u2212" if value < 0 and float(text) else "") + text


RATES = ("8%", "10%", "12%")
SENSITIVITY_LABELS = {
    "Revenue rate, 20 % lower or higher": "Revenue rate, \u00b1 20 %",
    "All capital, 20 % higher or lower": "All capital, \u00b1 20 %",
    "Power price, 50 % higher or lower": "Power price, \u00b1 50 %",
    "Power one year late": "Power one year late",
    "Power one year late, IT already bought": "One year late, chips already bought",
    "Later contracts, 20 % lower": "Second and third contracts 20 % lower",
}


def irr_rows(s: Svg, e: dict, names: list[str], y0: int, pitch: int) -> None:
    """IRR range per input on a common axis, the 8 to 12 % target shaded, the base case as a line."""
    x0, low, k = 14, -4.0, 372 / 20
    x = lambda v: x0 + (v - low) * k
    base, bottom = 100 * e["base"]["irr"], y0 + pitch * len(names)
    s.rect(x(8), y0, x(12) - x(8), bottom - y0, "#e6ebee")
    for v in (0, 4, 8, 12, 16):
        s.line(x(v), y0, x(v), bottom, "#aebbc3" if v in (8, 12) else GRID, 1)
        s.text(x(v), bottom + 17, f"{v} %", 13, 400, MUTED, "end" if v == 16 else "middle")
    for i, name in enumerate(names):
        y = y0 + i * pitch
        ends = [100 * c["irr"] for c in e["sensitivity"][name]]
        a, z = min([base, *ends]), max([base, *ends])
        s.rect(x(a), y + 21, max(x(z) - x(a), 2), 16, s.hatch, NAVY)
        s.text(x(a) - 5, y + 34, signed(a), 13, 700, INK, "end")
        if z > base:
            s.text(x(z) + 5, y + 34, signed(z), 13, 700)
    s.line(x(base), y0, x(base), bottom, INK, 3)
    for i, name in enumerate(names):
        label, y = SENSITIVITY_LABELS[name], y0 + i * pitch
        if x0 + 6.9 * len(label) > x(base):
            s.rect(x0, y + 2, 6.9 * len(label), 17, PAPER)
        s.text(x0, y + 15, label, 13, 600)


def fig_economics(e: dict) -> str:
    base, newer = e["base"], e["late_2026_prices"]
    need, have = e["breakeven_revenue_mm_per_mw_year"]["8%"], e["inputs"]["revenue_mm_per_mw_year"]
    names = list(SENSITIVITY_LABELS)[:4]
    s = Svg("1b", "Figure 2. NPV and IRR of a campus with 1 GW of IT load",
            "After tax, no debt. NPV at 2025 contract prices: "
            + ", ".join(f"USD {signed(base['npv_usd_bn'][r])} billion at {r}" for r in RATES)
            + ". At late 2026 prices: " + ", ".join(f"USD {signed(newer['npv_usd_bn'][r])} billion at {r}" for r in RATES)
            + f". IRR {100 * base['irr']:.1f} % and {100 * newer['irr']:.1f} %. IRR range for one change at a time: "
            + " ".join(f"{SENSITIVITY_LABELS[n]}: " + " to ".join(signed(100 * c["irr"]) for c in e["sensitivity"][n]) + " %." for n in names)
            + f" Break-even revenue at 8 %: USD {need:.1f} million per MW a year.", 676)
    s.text(14, 28, "NPV and IRR of a 1 GW campus", 19, 700, NAVY)
    s.text(14, 48, "1 GW of IT load, 15 years of service, after tax, no debt", 13, 400, MUTED)
    s.step(76, 1, "NPV, USD billion, at three discount rates")
    s.rect(14, 99, 20, 14, NAVY, NAVY)
    s.text(40, 111, "2025 contract prices", 13, 600)
    s.rect(200, 99, 20, 14, s.hatch, NAVY)
    s.text(226, 111, "late 2026 prices", 13, 600)
    zero, k = 168, 170 / 18.5
    for i, r in enumerate(RATES):
        y = 124 + i * 48
        s.text(14, y + 25, r.replace("%", " %"), 14, 700)
        a, b = base["npv_usd_bn"][r], newer["npv_usd_bn"][r]
        s.rect(zero + min(a, 0) * k, y, abs(a) * k, 18, NAVY, NAVY)
        s.text(zero + 7, y + 14, signed(a), 14, 700)
        s.rect(zero + min(b, 0) * k, y + 19, abs(b) * k, 18, s.hatch, NAVY)
        s.text(zero + b * k + 6, y + 33, signed(b), 14, 700)
    s.line(zero, 118, zero, 262, INK, 2)
    s.step(304, 2, f"IRR: {100 * base['irr']:.1f} %, against {100 * newer['irr']:.0f} % at late 2026 prices")
    s.text(14, 336, "2025 prices, one change at a time. Grey: 8 to 12 % target", 13, 400, MUTED)
    irr_rows(s, e, names, 346, 52)
    s.step(608, 3, "The rate it needs to earn 8 %")
    s.text(14, 640, f"USD {need:.1f} million per MW a year", 17, 700)
    s.text(14, 660, f"The 2025 contract pays {have:.1f}. Late 2026 contracts: about {e['inputs']['revenue_2026_mm_per_mw_year']:.0f}.", 13)
    return s.done()


def fig_npv(e: dict) -> str:
    cases = [("Base case", e["base"])]
    for name, ends in e["sensitivity"].items():
        words = {
            "Revenue rate, 20 % lower or higher": ("Revenue rate 20 % lower", "Revenue rate 20 % higher"),
            "All capital, 20 % higher or lower": ("All capital 20 % higher", "All capital 20 % lower"),
            "Power price, 50 % higher or lower": ("Power price 50 % higher", "Power price 50 % lower"),
        }.get(name, (SENSITIVITY_LABELS[name],))
        cases += list(zip(words, ends))
    order = ["Base case", "Revenue rate 20 % lower", "Revenue rate 20 % higher", "All capital 20 % higher",
             "All capital 20 % lower", "Power price 50 % higher", "Power price 50 % lower", "Power one year late",
             "One year late, chips already bought", "Second and third contracts 20 % lower"]
    lookup = dict(cases)
    pitch, y0 = 46, 88
    bottom = y0 + pitch * len(order)
    s = Svg("a1", "Figure A1. NPV at 8, 10 and 12 %, one change at a time",
            "USD billion, after tax, at 8, 10 and 12 %. "
            + " ".join(f"{n}: " + ", ".join(signed(lookup[n]["npv_usd_bn"][r]) for r in RATES) + "." for n in order), bottom + 30)
    s.text(14, 28, "NPV, USD billion, one change at a time", 19, 700, NAVY)
    x0, low, k = 22, -18.0, 356 / 27
    x = lambda v: x0 + (v - low) * k

    def mark(i, cx, cy):
        if i == 0:
            s.parts.append(f'<circle cx="{cx:.1f}" cy="{cy}" r="7" fill="{NAVY}" stroke="{PAPER}"/>')
        elif i == 1:
            s.rect(cx - 5.5, cy - 5.5, 11, 11, "#b9c7d0", NAVY)
        else:
            s.parts.append(f'<path d="M{cx:.1f} {cy - 7} l7 13 h-14 z" fill="{PAPER}" stroke="{NAVY}" stroke-width="2"/>')

    for i, label in enumerate(("at 8 %", "at 10 %", "at 12 %")):
        mark(i, 22 + i * 100, 52)
        s.text(36 + i * 100, 57, label, 13, 600)
    for v in (-15, -10, -5, 0, 5):
        s.line(x(v), y0 - 12, x(v), bottom, INK if v == 0 else GRID, 2 if v == 0 else 1)
        s.text(x(v), bottom + 18, signed(v, 0), 13, 400, MUTED, "middle")
    for i, name in enumerate(order):
        y = y0 + i * pitch
        tw = 10 + 6.9 * len(name)
        s.rect(14, y - 9, tw, 17, PAPER)
        s.text(14, y + 5, name, 13, 700 if i == 0 else 600)
        v = [lookup[name]["npv_usd_bn"][r] for r in RATES]
        s.line(x(min(v)), y + 21, x(max(v)), y + 21, NAVY, 2)
        for j in (2, 1, 0):
            mark(j, x(v[j]), y + 21)
    return s.done()


def fig_irr(e: dict) -> str:
    names = list(SENSITIVITY_LABELS)
    s = Svg("a2", "Figure A2. IRR, one change at a time",
            f"Base case {100 * e['base']['irr']:.1f} %. "
            + " ".join(f"{SENSITIVITY_LABELS[n]}: " + " to ".join(signed(100 * c["irr"]) for c in e["sensitivity"][n]) + " %." for n in names), 424)
    s.text(14, 28, "IRR after tax, one change at a time", 19, 700, NAVY)
    s.text(14, 48, f"Black line: base case, {100 * e['base']['irr']:.1f} %. Grey: 8 to 12 % target", 13, 400, MUTED)
    irr_rows(s, e, names, 62, 54)
    return s.done()


def html_table(head: list[str], rows: list[list[str]], caption: str, ident: str) -> str:
    cells = lambda tag, row: "".join(f"<{tag}>{escape(c)}</{tag}>" for c in row)
    return (
        f'<div class="tablewrap"><table id="{ident}">\n<thead><tr>'
        + "".join(f'<th scope="col">{escape(h)}</th>' for h in head) + "</tr></thead>\n<tbody>\n"
        + "\n".join(f"<tr>{cells('td', r)}</tr>" for r in rows)
        + f"\n</tbody>\n<caption>{caption}</caption>\n</table></div>"
    )


def result_row(name: str, r: dict) -> list[str]:
    return [name, *(signed(r["npv_usd_bn"][k]) for k in RATES), signed(100 * r["irr"]) + " %"]


def table_cash_flow(e: dict) -> str:
    f = e["cash_flow_usd_bn"]
    keys = ("facility_capex", "it_capex", "revenue", "power", "other_opex", "tax", "net")
    sign = {"facility_capex": -1, "it_capex": -1, "power": -1, "other_opex": -1, "tax": -1}
    show = lambda v: "0" if abs(v) < 0.005 else signed(v, 2)
    rows, total = [], 0.0
    for year in range(len(f["net"])):
        total += f["net"][year]
        rows.append([str(year + 1), *(show(sign.get(k, 1) * f[k][year]) for k in keys), show(total)])
    rows.append(["Total", *(show(sign.get(k, 1) * sum(f[k])) for k in keys), ""])
    return html_table(
        ["Year", "Facility", "IT equipment", "Revenue", "Power", "Other running cost", "Tax", "Net cash", "Cumulative"], rows,
        "Table A11. Yearly cash flow of the base case, USD billion in flat money. Year 1 starts at the investment decision. "
        "A positive tax entry is a loss used against the owner's other income. Rows may not add exactly because of rounding.", "table-a11")


def table_results(e: dict) -> str:
    rows = [result_row("Base case, 2025 contract prices", e["base"])]
    for name, ends in e["sensitivity"].items():
        parts = {
            "Revenue rate, 20 % lower or higher": ("Revenue rate 20 % lower", "Revenue rate 20 % higher"),
            "All capital, 20 % higher or lower": ("All capital 20 % higher", "All capital 20 % lower"),
            "Power price, 50 % higher or lower": ("Power price 50 % higher", "Power price 50 % lower"),
        }.get(name, (SENSITIVITY_LABELS[name],))
        rows += [result_row(n, r) for n, r in zip(parts, ends)]
    rows.append(result_row("Late 2026 prices and equipment cost", e["late_2026_prices"]))
    need, new = e["breakeven_revenue_mm_per_mw_year"], e["late_2026_prices"]["breakeven_revenue_mm_per_mw_year"]
    return html_table(
        ["Case", "NPV at 8 %", "NPV at 10 %", "NPV at 12 %", "IRR"], rows,
        "Table A10. NPV in USD billion and IRR, after tax. Revenue that gives a zero NPV at 8, 10 and 12 %: "
        f"USD {need['8%']:.1f}, {need['10%']:.1f} and {need['12%']:.1f} million per MW a year in the base case, "
        f"and {new['8%']:.1f}, {new['10%']:.1f} and {new['12%']:.1f} at the late 2026 equipment cost.", "table-a10")


def terminal_comparison(data: dict) -> str:
    with (LNG_DATA / "lng_cost_reference_class.csv").open(newline="", encoding="utf-8") as handle:
        costs = {r["LNG_PROJECT_ID"]: float(r["FID_COST_USD_MM"]) / 1000
                 for r in csv.DictReader(handle) if r["FID_COST_USD_MM"]}
    low, high = sorted((costs["louisiana_lng"], costs["rio_grande_lng_p1"]))
    cases = data["bottom_up_usd_bn"]
    return (f"{cases['low']['base'] / high:.1f} to {cases['high']['base'] / low:.1f} terminals "
            f"of USD {low:.1f} to {high:.1f} billion")


def terminal_row(e: dict) -> str:
    lng = e["lng_terminal"]
    npv = f"{lng['npv_usd_bn']['8%']:.1f}".replace("-", "−")
    return (
        f'<tr><td>LNG terminal, 10 mtpa</td><td>{npv}</td><td>{lng["irr"] * 100:.1f} %</td>'
        f'<td style="text-align:left">USD {e["inputs"]["lng_capex_mm"] / 1000:.1f} billion; fee of USD 2.75 per MMBtu '
        'on 90 % of output for 20 years; USD 0.81 operating cost <a href="#ref-118">[118]</a>; '
        'capital phased as the facility here, first LNG after four years</td></tr>'
    )


BUILDERS = {1: part_1, 2: part_2, 3: part_3, 4: part_4, 5: part_5}
MARK = re.compile(r"(<!-- infographic:start -->\n).*?(\n<!-- infographic:end -->)", re.S)


# Slot name: (page, builder, file name for a figure or None for a table).
APPENDIX_A = "ai-data-center-appendix-a-cost-method-sources.html"
SLOTS = {
    "economics": (PAGES[1], fig_economics, "part-1-economics.svg"),
    "npv": (APPENDIX_A, fig_npv, "appendix-a-npv.svg"),
    "irr": (APPENDIX_A, fig_irr, "appendix-a-irr.svg"),
    "cash-flow": (APPENDIX_A, table_cash_flow, None),
    "results": (APPENDIX_A, table_results, None),
    "lng-return": (APPENDIX_A, terminal_row, None),
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--refresh", action="store_true", help="rebuild the inputs from the two public repositories")
    parser.add_argument("--digitalmodel", type=Path, default=ROOT.parent / "digitalmodel")
    parser.add_argument("--worldenergydata", type=Path, default=ROOT.parent / "worldenergydata")
    args = parser.parse_args()
    if args.refresh:
        data = refresh(args.digitalmodel, args.worldenergydata)
        INPUTS.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        economics = refresh_economics(args.digitalmodel, args.worldenergydata)
        ECONOMICS.write_text(json.dumps(economics, indent=2) + "\n", encoding="utf-8")
    data = json.loads(INPUTS.read_text(encoding="utf-8"))
    SVG_DIR.mkdir(parents=True, exist_ok=True)
    for part, build in BUILDERS.items():
        svg = build(data)
        (SVG_DIR / f"part-{part}.svg").write_text(svg + "\n", encoding="utf-8")
        page = ROOT / "content/blog" / PAGES[part]
        html = page.read_text(encoding="utf-8")
        html, hits = MARK.subn(lambda m: m.group(1) + svg + m.group(2), html)
        # A part rewritten to the article standard opens with the shared range part instead.
        if hits == 0 and 'data-article-part="range"' in html:
            print(f"part {part}: {page.name} opens with the shared range part; SVG file only")
            continue
        if hits != 1:
            raise SystemExit(f"{page.name}: expected one infographic slot, found {hits}")
        page.write_text(html, encoding="utf-8")
        print(f"part {part}: {page.name}")
    economics = json.loads(ECONOMICS.read_text(encoding="utf-8"))
    replacements = [
        (APPENDIX_A, "terminals", terminal_comparison(data)),
        (PAGES[1], "lng-irr", f"{economics['lng_terminal']['irr'] * 100:.1f} %"),
    ]
    for name, (file, build, image) in SLOTS.items():
        body = build(economics)
        if image:
            (SVG_DIR / image).write_text(body + "\n", encoding="utf-8")
        replacements.append((file, name, f"\n{body}\n"))
    for file, name, body in replacements:
        page = ROOT / "content/blog" / file
        slot = re.compile(rf"(<!-- slot:{name}:start -->).*?(<!-- slot:{name}:end -->)", re.S)
        html, hits = slot.subn(lambda m: m.group(1) + body + m.group(2), page.read_text(encoding="utf-8"))
        if hits != 1:
            raise SystemExit(f"{page.name}: expected one slot {name}, found {hits}")
        page.write_text(html, encoding="utf-8")
        print(f"{name}: {page.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
