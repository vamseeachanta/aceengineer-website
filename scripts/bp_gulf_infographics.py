"""Draw the three infographics of the BP Gulf of America valuation article.

Run from the repository root: uv run --no-project python scripts/bp_gulf_infographics.py
(add --check to compare without writing). Every number comes from the saved
study results, results.json. The SVGs are 360 units wide with text of 13 units
or more for phones, and the fills differ in lightness for black and white.
"""

from __future__ import annotations

import json
import math
import re
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SLUG = "bp-gulf-of-america-value-five-platforms-two-hubs"
PAGE = ROOT / "content/blog" / f"{SLUG}.html"
RESULTS = ROOT / "assets/articles" / SLUG / "results.json"
SCENARIOS = ROOT / "assets/articles" / SLUG / "scenarios.json"
# BP's new Gulf facilities and expansions, from BP releases (sources in Appendix D, Table D1).
# (name, decision year as decimal or None, first oil as decimal, label for the right-hand note)
ROADMAP = (
    ("Argos Southwest Extension", None, 2025.6, "on line Aug 2025, 20,000 boe/d"),
    ("Atlantis drill centre and water injection", None, 2025.95, "Dec 2025 and Jul 2026, 25,000 boe/d"),
    ("Thunder Horse subsea pump", 2026.4, 2028.5, "decided May 2026, 15,000 boe/d"),
    ("Kaskida, new hub", 2024.6, 2029.5, "decided Jul 2024, 80,000 bbl/d"),
    ("Tiber-Guadalupe, new hub", 2025.75, 2030.5, "decided Sep 2025, 80,000 bbl/d"),
)
ROUTES = (
    ("plan", "Two new hubs (BP's plan)"),
    ("defer", "New hubs two years later"),
    ("selldown", "Sell 40% of both new hubs"),
    ("hold_by_infill", "Infill only, no limit (upper bound)"),
    ("brownfield", "Tiebacks, pumps and injection"),
    ("no_new_hubs", "No new hubs"),
)
GROUPS = (
    ("Five operated platforms", "operated base", "i-dark", ("Mad Dog + Argos", "Thunder Horse", "Atlantis", "Na Kika")),
    ("Shell-operated, BP share", "non-operated", "i-mid", ("Mars-Ursa", "Great White")),
    ("Two new hubs, not yet producing", "new hubs", "i-lite", ("Kaskida", "Tiber-Guadalupe")),
)


def bn(value: float) -> str:
    """USD million as billion, one decimal, halves rounded up."""
    return f"{math.floor(value / 100 + 0.5 + 1e-6) / 10:.1f}"


def whole(value: float) -> str:
    """Nearest whole number, halves rounded up (as in the article tests)."""
    return str(math.floor(value + 0.5 + 1e-6))


def text(x, y, content, anchor="start", size=14, bold=False, cls="c-ink") -> str:
    extra = f' text-anchor="{anchor}"' if anchor != "start" else ""
    extra += f' font-size="{size}"' if size != 14 else ""
    extra += ' font-weight="700"' if bold else ""
    return f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}"{extra}>{escape(content)}</text>'


def rect(x, y, w, h, cls) -> str:
    return f'<rect class="{cls}" x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}"/>'


def svg(n: int, height: int, title: str, desc: str, head: tuple[str, str], body: list[str]) -> str:
    return "\n".join([
        f'<svg class="info" viewBox="0 0 360 {height}" role="img" aria-labelledby="i{n}-t i{n}-d" '
        'xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="14">',
        f'<title id="i{n}-t">{escape(title)}</title>',
        f'<desc id="i{n}-d">{escape(desc)}</desc>',
        f'<rect class="c-bg" width="360" height="{height}"/>',
        text(12, 25, head[0], size=17, bold=True),
        text(12, 46, head[1], size=17, bold=True),
        *body,
        "</svg>",
    ])


def answer(r: dict) -> str:
    """Total value at $70 Brent and its split by asset."""
    mid, low, high = (r["decks"][d] for d in ("mid", "low", "high"))
    value = lambda name: mid[name]["npv10"]  # noqa: E731
    total = value("total")
    out, x = [], 12.0
    for _, key, cls, _ in GROUPS:
        width = 336 * value(key) / sum(value(g[1]) for g in GROUPS)
        out.append(rect(x, 58, width, 26, cls))
        x += width
    y, scale = 106.0, 150 / value("Mad Dog + Argos")
    for label, key, cls, assets in GROUPS:
        out += [rect(12, y - 11, 12, 12, cls), text(30, y, label, bold=True), text(348, y, bn(value(key)), "end", bold=True)]
        for name in assets:
            y += 23
            width = value(name) * scale
            out += [text(30, y, name), rect(150, y - 12, width, 15, cls), text(156 + width, y, bn(value(name)))]
        y += 29
    out.append(text(12, 394, f"At $60 Brent: {bn(low['total']['npv10'])}. At $80: {bn(high['total']['npv10'])}.", bold=True))
    out.append(text(12, 414, "USD billion, BP share after royalty and tax", size=13, cls="c-mut"))
    split = "; ".join(
        f"{label} {bn(value(key))} ({', '.join(f'{a} {bn(value(a))}' for a in assets)})" for label, key, _, assets in GROUPS
    )
    desc = (
        f"NPV10 at 70 dollar Brent, USD billion: total {bn(total)}. {split}. "
        f"The total is {bn(low['total']['npv10'])} at 60 dollars and {bn(high['total']['npv10'])} at 80 dollars."
    )
    head = ("BP's Gulf of America business:", f"about ${total / 1000:.0f} billion at $70 Brent")
    return svg(1, 426, "Value of BP's Gulf of America business by asset", desc, head, out)


def handover(r: dict) -> str:
    """Value of the producing and new hubs in 2027 and 2031."""
    now, later = r["decks"]["mid"], r["checks"]["npv10_at_2031"]
    columns = []
    for year, get in (("2027", lambda k: now[k]["npv10"]), ("2031", lambda k: later[k])):
        columns.append((year, get("operated base") + get("non-operated"), get("new hubs"), get("total")))
    base, scale, width, out = 300.0, 200 / 25000, 84, []
    for x, (year, old, new, total) in zip((128, 256), columns):
        top_old = base - old * scale
        top_new = top_old - new * scale
        out += [
            rect(x, top_old, width, old * scale, "i-dark"),
            rect(x, top_new, width, new * scale, "i-lite"),
            text(x + width / 2, top_old + old * scale / 2 + 6, bn(old), "middle", 17, True, "i-on"),
            text(x + width / 2, top_new + new * scale / 2 + 6, bn(new), "middle", 17, True),
            text(x + width / 2, top_new - 8, f"total {bn(total)}", "middle", bold=True),
            text(x + width / 2, 320, f"January {year}", "middle"),
        ]
    out += [
        rect(12, 108, 12, 12, "i-lite"), text(30, 119, "Two new", bold=True), text(30, 136, "hubs", bold=True),
        rect(12, 210, 12, 12, "i-dark"), text(30, 221, "Producing", bold=True), text(30, 238, "hubs", bold=True),
        f'<line class="c-base" x1="112" x2="348" y1="{base:.0f}" y2="{base:.0f}"/>',
        text(12, 346, "NPV10 at $70 Brent, USD billion, BP share after tax", size=13, cls="c-mut"),
    ]
    a, b = columns
    desc = (
        f"Two stacked columns. January 2027: producing hubs {bn(a[1])}, new hubs {bn(a[2])}, total {bn(a[3])} USD billion. "
        f"January 2031: producing hubs {bn(b[1])}, new hubs {bn(b[2])}, total {bn(b[3])} USD billion."
    )
    head = ("Kaskida and Tiber replace the value", "that the producing hubs lose")
    return svg(2, 358, "Value of the producing hubs and the new hubs in 2027 and 2031", desc, head, out)


def ranges(r: dict) -> str:
    """Total value over the range of each of the three largest uncertainties."""
    cases, tornado = r["volume_cases"], r["tornado"]
    mid = r["decks"]["mid"]["total"]["npv10"]
    rows = (
        ("1. Oil left in the producing hubs", cases["booked"]["total"]["npv10"], cases["high"]["total"]["npv10"],
         ("Low: BOEM remaining oil, no new wells", "High: decline as gentle as the best fit")),
        ("2. Oil price", tornado["price"]["low"]["total"], tornado["price"]["high"]["total"],
         ("Low: $60 Brent", "High: $80 Brent")),
        ("3. Oil from the Kaskida and Tiber wells", tornado["recoverable"]["low"]["total"], tornado["recoverable"]["high"]["total"],
         ("Low: 25% less oil", "High: 25% more oil")),
    )
    left, scale, out, parts = 12, 336 / 32000, [], []
    x_mid = left + mid * scale
    for i, (label, low, high, notes) in enumerate(rows):
        y = 78 + i * 104
        out += [
            text(12, y, label, bold=True),
            rect(left, y + 10, 336, 22, "i-open"),
            rect(left + low * scale, y + 10, (high - low) * scale, 22, "i-mid"),
            rect(x_mid - 2, y + 6, 4, 30, "i-dark"),
            text(left + low * scale - 5, y + 26, bn(low), "end", bold=True),
            text(left + high * scale + 4, y + 26, bn(high), bold=True),
            text(12, y + 52, notes[0], size=13), text(12, y + 69, notes[1], size=13),
        ]
        parts.append(f"{label[3:]}: {bn(low)} to {bn(high)}")
    out += [
        rect(12, 370, 4, 16, "i-dark"),
        text(24, 383, f"Middle case, {bn(mid)}. USD billion, NPV10", size=13),
    ]
    desc = f"Total NPV10 in USD billion over the range of each uncertainty, around a middle case of {bn(mid)}. {'; '.join(parts)}."
    head = ("Remaining oil moves the total most,", "then the oil price")
    return svg(3, 396, "Range of total value for the three largest uncertainties", desc, head, out)


def roadmap(r: dict, sc: dict) -> str:
    """Timeline of BP's new Gulf facilities: decision to first oil, then the years to each hub's peak."""
    x0, x1, y0, y1 = 12.0, 348.0, 2024.0, 2035.0
    px = lambda year: x0 + (x1 - x0) * (year - y0) / (y1 - y0)  # noqa: E731
    out, parts = [], []
    peaks = {h: max(v, key=lambda y: v[y]) for h, v in sc["new_hub_gross_bopd"].items()}
    for i, (name, decided, start, note) in enumerate(ROADMAP):
        y = 80 + i * 60
        out.append(text(12, y, name, bold=True))
        bar = y + 8
        x = px(2030.99)
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{bar - 4}" y2="{bar + 18}" stroke="#111418" stroke-width="1.5" stroke-dasharray="4 3"/>')
        if decided is not None:
            out.append(rect(px(decided), bar, px(start) - px(decided), 14, "i-open"))
        hub = next((h for h in peaks if name.startswith(h.split("-")[0])), None)
        if hub:
            end = int(peaks[hub]) + 1.0
            out.append(rect(px(start), bar, px(end) - px(start), 14, "i-dark"))
        out.append(f'<circle class="c-ink" cx="{px(start):.1f}" cy="{bar + 7:.1f}" r="5"/>')
        out.append(text(12, bar + 33, note, size=13))
        parts.append(f"{name}: {note}" + (f", peak in {peaks[hub]}" if hub else ""))
    axis = 80 + len(ROADMAP) * 60 - 8
    for year in (2025, 2027, 2029, 2031, 2033):
        out.append(text(px(year), axis + 16, str(year), "middle", size=13, cls="c-mut"))
    out.append(f'<line class="c-base" x1="{x0:.0f}" x2="{x1:.0f}" y1="{axis}" y2="{axis}"/>')
    k = axis + 38
    out += [
        rect(12, k - 10, 20, 12, "i-open"), text(38, k, "Decision to first oil", size=13),
        rect(190, k - 10, 20, 12, "i-dark"), text(216, k, "Ramp-up to peak", size=13),
        f'<circle class="c-ink" cx="22" cy="{k + 18}" r="5"/>', text(38, k + 23, "First oil", size=13),
        f'<line x1="190" x2="210" y1="{k + 18}" y2="{k + 18}" stroke="#111418" stroke-width="1.5" stroke-dasharray="4 3"/>',
        text(216, k + 23, "End 2030: BP aims", size=13), text(216, k + 40, "for 400,000+ boe/d", size=13),
    ]
    desc = "Timeline from 2024 to 2035. " + "; ".join(parts) + ". BP aims for more than 400,000 boe per day of capacity by 2030."
    head = ("Six projects reach first oil", "between 2025 and 2030")
    return svg(4, k + 54, "Roadmap of BP's new Gulf of America facilities", desc, head, out)


def routes(r: dict, sc: dict) -> str:
    """BP's Gulf output in 2030 and 2035 for each route, against the 2027 level."""
    years = sc["years"]
    i30, i35 = years.index(2030), years.index(2035)
    today = sc["plan"]["kboed"]["total"][0]
    lo, hi, x0, x1 = 150.0, 400.0, 12.0, 348.0
    px = lambda v: x0 + (x1 - x0) * (v - lo) / (hi - lo)  # noqa: E731
    out, parts = [], []
    top, step = 66, 46
    for i, (key, label) in enumerate(ROUTES):
        t = sc[key]["kboed"]["total"]
        a, b = t[i30], t[i35]
        y = top + i * step
        out.append(text(12, y + 12, label, bold=True))
        dot = y + 28
        xt = px(today)
        out.append(f'<line x1="{xt:.1f}" x2="{xt:.1f}" y1="{dot - 13}" y2="{dot + 13}" stroke="#111418" stroke-width="1.5" stroke-dasharray="4 3"/>')
        out.append(f'<line x1="{px(min(a, b)):.1f}" x2="{px(max(a, b)):.1f}" y1="{dot}" y2="{dot}" stroke="#4a5560" stroke-width="2"/>')
        out.append(f'<circle cx="{px(a):.1f}" cy="{dot}" r="6" fill="#fff" stroke="#111418" stroke-width="2"/>')
        out.append(f'<circle class="c-ink" cx="{px(b):.1f}" cy="{dot}" r="6"/>')
        out.append(text(px(b) + (10 if b >= a else -10), dot + 5, whole(b), "start" if b >= a else "end", size=13, bold=True))
        parts.append(f"{label}: {whole(a)} in 2030, {whole(b)} in 2035")
    base = top + len(ROUTES) * step + 4
    out.append(f'<line class="c-base" x1="{x0:.0f}" x2="{x1:.0f}" y1="{base}" y2="{base}"/>')
    for v in (200, 250, 300, 350):
        out.append(text(px(v), base + 16, str(v), "middle", size=13, cls="c-mut"))
    out += [
        f'<circle cx="18" cy="{base + 38}" r="6" fill="#fff" stroke="#111418" stroke-width="2"/>', text(30, base + 43, "2030", size=13),
        f'<circle class="c-ink" cx="84" cy="{base + 38}" r="6"/>', text(96, base + 43, "2035", size=13),
        f'<line x1="146" x2="166" y1="{base + 38}" y2="{base + 38}" stroke="#111418" stroke-width="1.5" stroke-dasharray="4 3"/>',
        text(172, base + 43, f"2027 level, {whole(today)}", size=13),
        text(12, base + 66, "BP net output, thousand boe/d, $70 Brent", size=13, cls="c-mut"),
    ]
    desc = (f"Dot chart of BP net Gulf output in thousand boe per day, 2027 level {whole(today)}. " + "; ".join(parts) + ".")
    head = ("Without the new hubs, output falls", "below today's level by the mid-2030s")
    return svg(5, base + 80, "BP Gulf output in 2030 and 2035 by route", desc, head, out)


def main() -> int:
    results = json.loads(RESULTS.read_text(encoding="utf-8"))
    results["_scenarios"] = json.loads(SCENARIOS.read_text(encoding="utf-8"))
    page = before = PAGE.read_text(encoding="utf-8")
    sc = results.pop("_scenarios")
    draws = (("answer", answer), ("handover", handover), ("ranges", ranges),
             ("roadmap", lambda r: roadmap(r, sc)), ("routes", lambda r: routes(r, sc)))
    for name, draw in draws:
        block = f"<!-- gen:{name} -->\n{draw(results)}\n<!-- /gen:{name} -->"
        page, count = re.subn(rf"<!-- gen:{name} -->.*?<!-- /gen:{name} -->", lambda _: block, page, flags=re.S)
        if count != 1:
            raise SystemExit(f"marker {name} found {count} times")
    if "--check" in sys.argv:
        print("infographics match results.json" if page == before else "infographics are out of date")
        return int(page != before)
    PAGE.write_text(page, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
