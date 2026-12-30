"""Infographics for the five parts of the LNG export terminals series.

Each function returns one portrait SVG, 360 by 426 units, so that 14 unit text
stays readable on a phone. Every mark carries its value as text and the fills
differ in lightness, so the figures also read in black and white. Numbers come
from the digitalmodel and worldenergydata outputs kept with the series, except
the published values in ``COST_RANGES``, ``AREA_GROUPS`` and ``SOLD_AT_FID_PCT``,
which the tests check against the appendix tables and text.
"""

from __future__ import annotations

from html import escape

W, H = 360, 426
FONT = 'font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="14"'
BOLD = ' font-weight="700"'

# Reported cost per tpa at FID: label, lowest, highest, class (Table A2)
COST_RANGES = (
    ("US Gulf Coast, 2019", 578, 710, "i-mid"),
    ("Qatar, 2021", 871, 898, "i-mid"),
    ("US Gulf Coast, 2022 to 2025", 963, 1170, "i-dark"),
    ("Australia, 2009 to 2012", 1765, 4048, "i-mid"),
)
# Share of plant cost by area, OIES NG 83 (2014), grouped (Figure A1)
AREA_GROUPS = (
    ("Liquefaction and refrigeration", 42, "i-dark"),
    ("Tanks, jetty and flare", 27, "i-mid"),
    ("Power and utilities", 20, "i-lite"),
    ("Gas treatment and site", 11, "i-open"),
)
SOLD_AT_FID_PCT = 92  # Rio Grande Phase 1, 16.2 of 17.6 mtpa under contract


def _t(x, y, text, cls="c-ink", anchor="start", size=14, bold=False) -> str:
    a = "" if anchor == "start" else f' text-anchor="{anchor}"'
    s = "" if size == 14 else f' font-size="{size}"'
    return f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}"{a}{s}{BOLD if bold else ""}>{escape(text)}</text>'


def _bar(x, y, w, h, cls, title) -> str:
    return (
        f'<g class="pt"><title>{escape(title)}</title>'
        f'<rect class="{cls}" x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}"/></g>'
    )


def _open(n: int, title: str, desc: str, head: tuple[str, ...]) -> list[str]:
    out = [
        f'<svg class="chart info" viewBox="0 0 {W} {H}" role="img" aria-labelledby="i{n}-t i{n}-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        f'<title id="i{n}-t">Figure 1. {escape(title)}</title>',
        f'<desc id="i{n}-d">{escape(desc)}</desc>',
        f'<rect class="c-bg" width="{W}" height="{H}"/>',
    ]
    for i, line in enumerate(head):
        out.append(_t(12, 26 + i * 21, line, size=17, bold=True))
    return out


def lead(model: dict, econ: dict) -> tuple[str, str]:
    """Build cost, yearly money and payback of one typical terminal."""
    title = "One LNG export terminal, from build cost to payback"
    ty = model["typical"]
    pay = next(p for p in econ["payback"] if p["fee_usd_per_mmbtu"] == 2.75)
    years = [p["simple_years"] for p in econ["payback"]]
    total, lo, hi = (f"{ty[k]:.1f}" for k in ("total_usd_bn", "low_usd_bn", "high_usd_bn"))
    fee, om, cash = (pay[k] / 1e9 for k in ("fee_revenue_usd_per_year", "fixed_opex_usd_per_year", "annual_cash_usd"))
    cargoes = f"{econ['cargoes_per_year']:.0f}"
    cargo = f"{econ['sales']['cargo_fob_value_usd'] / 1e6:.0f}"
    contract = econ["breakeven"]["contract_years"]
    desc = (
        f"A 10 mtpa US Gulf Coast plant costs about {total} billion 2026 US dollars to build, with an 80% range of {lo} to {hi} billion. "
        f"It loads about {cargoes} cargoes a year, each worth about {cargo} million dollars at the terminal. "
        f"Each year it earns {fee:.2f} billion dollars of fixed fees, spends {om:.2f} billion on operations and maintenance and keeps {cash:.2f} billion. "
        f"That repays the build in about {pay['simple_years']:.0f} years of a {contract} year contract; the range over the public fees is {min(years):.0f} to {max(years):.0f} years."
    )
    o = _open(1, title, desc, ("One LNG terminal: what it costs,", "what it earns, when it pays back"))
    o.append('<rect class="i-dark" x="12" y="60" width="336" height="74" rx="6"/>')
    o.append(_t(24, 81, "BUILD, ONCE", "i-on", size=14, bold=True))
    o.append(_t(24, 115, f"USD {total} bn", "i-on", size=29, bold=True))
    o.append(_t(336, 81, "10 million tonnes a year", "i-on", "end"))
    o.append(_t(336, 103, "likely range", "i-on", "end"))
    o.append(_t(336, 122, f"{lo} to {hi} bn", "i-on", "end"))
    o.append('<path class="c-arrow" d="M168 138h24l-12 11z"/>')
    o.append('<rect class="b-in" x="12" y="153" width="336" height="48" rx="6"/>')
    o.append(_t(24, 173, "SELL, EVERY YEAR", bold=True))
    o.append(_t(24, 192, f"about {cargoes} cargoes, each worth USD {cargo} million"))
    o.append('<path class="c-arrow" d="M168 205h24l-12 11z"/>')
    o.append(_t(12, 236, "WHAT THE OWNER KEEPS, USD billion a year", bold=True))
    x0, k = 132, 168 / fee
    for y, label, start, val, cls in (
        (246, "Fixed fee in", 0, fee, "i-mid"),
        (270, "Running cost", cash, om, "i-open"),
        (294, "Left over", 0, cash, "i-dark"),
    ):
        o.append(_t(12, y + 14, label))
        o.append(_bar(x0 + start * k, y, val * k, 18, cls, f"{label}: USD {val:.2f} billion a year"))
        o.append(_t(x0 + (start + val) * k + 6, y + 14, f"{val:.2f}", bold=True))
    o.append(_t(12, 340, f"PAID BACK IN ABOUT {pay['simple_years']:.0f} YEARS", size=16, bold=True))
    o.append(_t(12, 358, f"of a {contract}-year contract (one box is one year)"))
    bw = 336 / contract
    for i in range(contract):
        x = 12 + i * bw
        o.append(f'<rect class="i-open" x="{x + 1:.1f}" y="366" width="{bw - 2:.1f}" height="22"/>')
        part = min(1.0, max(0.0, pay["simple_years"] - i))
        if part > 0:
            o.append(f'<rect class="i-dark" x="{x + 1:.1f}" y="366" width="{(bw - 2) * part:.1f}" height="22"/>')
    o.append(_t(12, 405, f"{min(years):.0f} to {max(years):.0f} years over the range of public fees.", "c-mut"))
    o.append(_t(12, 421, "Before tax, interest and time to build.", "c-mut"))
    o.append("</svg>")
    return title, "\n".join(o)


def cost(model: dict) -> tuple[str, str]:
    """Cost per tonne of capacity by wave, and where the money goes."""
    title = "What an LNG export terminal costs per tonne of yearly capacity, and where the money goes"
    ty = model["typical"]
    rows = [*COST_RANGES]
    desc = (
        "Reported cost at sanction in US dollars per tonne per annum, money of the year: "
        + "; ".join(f"{n}, {a:,} to {b:,}" for n, a, b, _ in rows)
        + f". A typical new 10 mtpa US plant in 2026 dollars: {ty['usd_per_tpa']:,.0f}, 80% range {ty['low_usd_per_tpa']:,.0f} to {ty['high_usd_per_tpa']:,.0f}. "
        + "Average shares of plant cost: " + "; ".join(f"{n} {s}%" for n, s, _ in AREA_GROUPS) + "."
    )
    o = _open(2, title, desc, ("What a terminal costs, in USD per", "tonne of yearly capacity"))
    top, step = 66, 38
    x0, k = 12, 336 / 4200
    for i, (name, a, b, cls) in enumerate(rows):
        y = top + i * step
        o.append(_t(12, y + 12, name))
        o.append(_t(348, y + 12, f"{a:,} to {b:,}", anchor="end", bold=True))
        o.append(f'<line class="c-grid" x1="12" x2="348" y1="{y + 30}" y2="{y + 30}"/>')
        o.append(_bar(x0 + a * k, y + 18, max(4, (b - a) * k), 12, cls, f"{name}: {a:,} to {b:,} USD per tpa at FID"))
    y = top + len(rows) * step + 8
    o.append(f'<rect class="b-in" x="6" y="{y - 6}" width="348" height="58" rx="6"/>')
    o.append(_t(12, y + 12, "New 10 mtpa US plant, 2026 dollars", bold=True))
    o.append(_t(348, y + 12, f"{ty['usd_per_tpa']:,.0f}", anchor="end", bold=True))
    lo, hi = ty["low_usd_per_tpa"], ty["high_usd_per_tpa"]
    o.append(_bar(x0 + lo * k, y + 20, (hi - lo) * k, 10, "i-lite", f"Typical new plant: 80% range {lo:,.0f} to {hi:,.0f} USD per tpa"))
    o.append(f'<rect class="i-dark" x="{x0 + ty["usd_per_tpa"] * k - 2:.1f}" y="{y + 16}" width="4" height="18"/>')
    o.append(_t(12, y + 46, f"mark: median; bar: likely range, {lo:,.0f} to {hi:,.0f}", "c-mut"))
    y = 304
    o.append(_t(12, y, "Where the money goes, % of plant cost", bold=True))
    x = 12.0
    for name, share, cls in AREA_GROUPS:
        w = 336 * share / 100
        o.append(_bar(x, y + 10, w - 2, 24, cls, f"{name}: {share}% of plant cost"))
        x += w
    for i, (name, share, cls) in enumerate(AREA_GROUPS):
        yy = y + 54 + i * 18
        o.append(f'<rect class="{cls}" x="12" y="{yy - 11}" width="12" height="12"/>')
        o.append(_t(30, yy, name))
        o.append(_t(348, yy, f"{share}%", anchor="end", bold=True))
    o.append("</svg>")
    return title, "\n".join(o)


def gates(trade: dict) -> tuple[str, str]:
    """What must be in place before sanction, and months from sanction to first LNG."""
    title = "What has to be in place before the decision to build, and how long US terminals then took"
    names = {
        "sabine_pass_t6": "Sabine Pass Train 6", "calcasieu_pass": "Calcasieu Pass", "corpus_christi_stage3": "Corpus Christi Stage 3",
        "plaquemines_p1": "Plaquemines Phase 1", "cameron_lng_t1_3": "Cameron LNG", "golden_pass_lng": "Golden Pass",
    }
    times = sorted(trade["build_times"], key=lambda b: (b["MONTHS"], b["FID_DATE"]))
    desc = (
        f"Before the final investment decision: buyers, with {SOLD_AT_FID_PCT}% of capacity sold at Rio Grande Phase 1; FERC approval for onshore and nearshore terminals or a MARAD licence for deepwater ports, and DOE export authorisation; "
        "lenders; and a builder. Months from the decision to first LNG: "
        + ", ".join(f"{names[b['LNG_PROJECT_ID']]} {b['MONTHS']}" for b in times) + "."
    )
    o = _open(3, title, desc, ("Four locks before the decision to", "build, then 2.5 to 7 years of work"))
    locks = (
        ("1 BUYERS", f"{SOLD_AT_FID_PCT}% sold first", "at Rio Grande"),
        ("2 PERMITS", "FERC on/near shore", "DOE for exports"),
        ("3 LENDERS", "up to USD 21 bn", "at Plaquemines"),
        ("4 BUILDER", "few firms build", "plants this large"),
    )
    for i, (a, b, c) in enumerate(locks):
        x, y = 12 + (i % 2) * 171, 60 + (i // 2) * 72
        o.append(f'<rect class="b-in" x="{x}" y="{y}" width="165" height="66" rx="6"/>')
        o.append(_t(x + 10, y + 20, a, bold=True))
        o.append(_t(x + 10, y + 39, b))
        o.append(_t(x + 10, y + 56, c))
    o.append('<rect class="i-dark" x="12" y="206" width="336" height="28" rx="6"/>')
    o.append(_t(180, 225, "FINAL INVESTMENT DECISION", "i-on", "middle", bold=True))
    o.append(_t(12, 256, "Months from decision to first LNG", bold=True))
    k = 130 / 85
    for i, b in enumerate(times):
        y = 266 + i * 23
        slow = b["MONTHS"] > 40
        name = names[b["LNG_PROJECT_ID"]]
        o.append(_t(12, y + 13, name))
        o.append(_bar(178, y, b["MONTHS"] * k, 17, "i-dark" if slow else "i-mid", f"{name}: {b['MONTHS']} months from FID to first LNG"))
        o.append(_t(178 + b["MONTHS"] * k + 6, y + 13, str(b["MONTHS"]), bold=True))
    o.append(_t(12, 420, "Dark bars: projects that took over 40 months.", "c-mut"))
    o.append("</svg>")
    return title, "\n".join(o)


def cargo_parts(econ: dict) -> dict[str, float]:
    """Split of one cargo's sale value in northwest Europe, USD million."""
    r = next(r for r in econ["routes"] if "Europe" in r["route"])
    prices = econ["inputs"]["prices"]
    loaded = r["loaded_mmbtu"]
    gas = prices["henry_hub_usd_per_mmbtu"]["value"] * prices["hh_multiplier"]["value"] * loaded
    fee = prices["fixed_fee_usd_per_mmbtu"]["value"] * loaded
    cost_ = r["delivered_cost_usd_per_mmbtu"] * r["delivered_mmbtu"]
    return {
        "gas": gas / 1e6, "fee": fee / 1e6, "ship": (cost_ - gas - fee) / 1e6,
        "margin": (r["destination_value_usd"] - cost_) / 1e6,
        "fob": r["fob_value_usd"] / 1e6, "sale": r["destination_value_usd"] / 1e6,
    }


def cargo(econ: dict) -> tuple[str, str]:
    """Who is paid out of the sale of one cargo."""
    title = "Who gets paid when one US cargo is sold in Europe, 2025 prices"
    c = cargo_parts(econ)
    rows = (
        ("US gas and fuel", "gas suppliers and pipelines", c["gas"], "i-lite"),
        ("Terminal fee", "the terminal owner", c["fee"], "i-dark"),
        ("Ship, 12 days each way", "the ship owner", c["ship"], "i-mid"),
        ("Margin", "the buyer who resells it", c["margin"], "i-open"),
    )
    desc = (
        f"A full 174,000 cubic metre cargo sold in northwest Europe at 2025 prices brings about {c['sale']:.0f} million US dollars. "
        + " ".join(f"{n}, {who}: {v:.1f} million." for n, who, v, _ in rows)
        + f" At the terminal the cargo is worth about {c['fob']:.0f} million."
    )
    o = _open(4, title, desc, (f"One cargo sells for about USD {c['sale']:.0f} million", "in Europe, shared four ways"))
    o.append(_t(12, 72, "174,000 m³ ship, 2025 prices, USD million", "c-mut"))
    k = 280 / c["sale"]
    start = 0.0
    for i, (name, who, val, cls) in enumerate(rows):
        y = 84 + i * 66
        o.append(_t(12, y + 14, name, bold=True))
        o.append(_t(12, y + 31, f"to {who}"))
        o.append(_bar(12 + start * k, y + 37, max(3, val * k), 18, cls, f"{name}: USD {val:.1f} million"))
        o.append(_t(12 + (start + val) * k + 6, y + 51, f"{val:.1f}", bold=True))
        start += val
    o.append('<line class="c-base" x1="12" x2="348" y1="352" y2="352"/>')
    o.append(_t(12, 372, f"At the terminal gate: USD {c['fob']:.0f} million", bold=True))
    o.append(_t(12, 391, f"At the European price: USD {c['sale']:.0f} million", bold=True))
    o.append(_t(12, 411, "The margin still has to cover regasification.", "c-mut"))
    o.append("</svg>")
    return title, "\n".join(o)


def payback(econ: dict) -> tuple[str, str]:
    """Years to repay at each public fee, and the fee a contract would need."""
    title = "The fee decides the payback: years of exports needed at each fixed fee, and the fee a 20-year contract needs"
    b = econ["breakeven"]
    n = b["contract_years"]
    need0, need8 = b["simple_fee_usd_per_mmbtu"], b["discounted_fee_usd_per_mmbtu"]
    rate = f"{b['discount_rate'] * 100:.0f}%"
    fees = [p["fee_usd_per_mmbtu"] for p in econ["payback"]]
    desc = (
        "Years of exports that repay an 11.8 billion dollar, 10 mtpa plant, before discounting: "
        + ", ".join(f"{p['simple_years']:.1f} years at a fee of {p['fee_usd_per_mmbtu']:.2f} dollars per MMBtu" for p in econ["payback"])
        + f". To repay within a {n} year contract the fee must be {need0:.2f} with no return on the money and {need8:.2f} with {rate} a year; the public fees run from {min(fees):.2f} to {max(fees):.2f}."
    )
    o = _open(5, title, desc, ("The fee decides how fast an", "LNG terminal pays back"))
    o.append(_t(12, 72, "Years to repay USD 11.8 bn, no return", bold=True))
    x0, k = 100, 200 / n
    o.append(f'<line class="q80" x1="{x0 + n * k}" x2="{x0 + n * k}" y1="96" y2="198"/>')
    o.append(_t(348, 91, f"{n}-year contract ends", "c-mut", "end"))
    for i, p in enumerate(econ["payback"]):
        y = 102 + i * 32
        o.append(_t(12, y + 16, f"USD {p['fee_usd_per_mmbtu']:.2f}"))
        o.append(_bar(x0, y, p["simple_years"] * k, 22, ("i-mid", "i-dark", "i-mid")[i], f"Fee USD {p['fee_usd_per_mmbtu']:.2f} per MMBtu: {p['simple_years']:.1f} years"))
        o.append(_t(348, y + 16, f"{p['simple_years']:.1f}", anchor="end", bold=True))
    o.append(_t(12, 214, "Fixed fee per MMBtu of LNG", "c-mut"))
    o.append('<line class="c-grid" x1="12" x2="348" y1="228" y2="228"/>')
    o.append(_t(12, 250, f"Fee needed to repay in {n} years", bold=True))
    lo, hi = 2.0, 3.6
    X = lambda v: 24 + (v - lo) / (hi - lo) * 312  # noqa: E731
    o.append(_t(X((min(fees) + max(fees)) / 2), 274, f"public fees, {min(fees):.2f} to {max(fees):.2f}", anchor="middle"))
    o.append(_bar(X(min(fees)), 281, X(max(fees)) - X(min(fees)), 22, "i-lite", f"Public fixed fees: USD {min(fees):.2f} to {max(fees):.2f} per MMBtu"))
    o.append('<line class="c-base" x1="24" x2="336" y1="303" y2="303"/>')
    for v, a, c_, anchor, tx in ((need0, f"{need0:.2f}", "money back only", "start", 12), (need8, f"{need8:.2f}", f"with {rate} a year", "end", 348)):
        o.append(f'<g class="pt"><title>Fee needed, {c_}: USD {v:.2f} per MMBtu</title><path class="i-dark" d="M{X(v):.1f} 306l8 14h-16z"/></g>')
        o.append(f'<line class="q50" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="320" y2="336"/>')
        o.append(_t(tx, 354, f"USD {a}", anchor=anchor, size=17, bold=True))
        o.append(_t(tx, 372, c_, anchor=anchor))
    o.append(_t(12, 400, f"An {rate} return needs a higher fee than the", "c-mut"))
    o.append(_t(12, 418, "public Sabine Pass range.", "c-mut"))
    o.append("</svg>")
    return title, "\n".join(o)
