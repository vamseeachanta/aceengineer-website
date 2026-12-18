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
GROUPS = (
    ("Five operated platforms", "operated base", "i-dark", ("Mad Dog + Argos", "Thunder Horse", "Atlantis", "Na Kika")),
    ("Shell-operated, BP share", "non-operated", "i-mid", ("Mars-Ursa", "Great White")),
    ("Two new hubs, not yet producing", "new hubs", "i-lite", ("Kaskida", "Tiber-Guadalupe")),
)


def bn(value: float) -> str:
    """USD million as billion, one decimal, halves rounded up."""
    return f"{math.floor(value / 100 + 0.5 + 1e-6) / 10:.1f}"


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


def main() -> int:
    results = json.loads(RESULTS.read_text(encoding="utf-8"))
    page = before = PAGE.read_text(encoding="utf-8")
    for name, draw in (("answer", answer), ("handover", handover), ("ranges", ranges)):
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
