"""Refresh Part 1 cost figures, tables and the downloadable calculation.

Run python3.12 scripts/articles/wind1_refresh.py from the website checkout.
Uses the site's Playwright dependency and installed Chrome to render the PNGs.
No network or sibling checkout required.
"""

import json
import subprocess

import wind1_costs as costs
from wind1_bottom_up_figures import DATA, ROOT, fig_capex, fmt, hbar_rows, svg_open
from wind1_infographics import ASSETS, part_1a, part_1c, part_1e

BLOG = ROOT / "content/blog"
SLUG = DATA.parent.name
PAGES = {
    "1a": BLOG / f"{SLUG}.html",
    "1c": BLOG / "what-goes-into-an-offshore-wind-farm-piece-by-piece.html",
    "1e": BLOG / "building-an-offshore-wind-farm-model-from-the-bottom-up.html",
    "b": BLOG / SLUG / "farm-elements-costs-and-constraints.html",
    "c": BLOG / SLUG / "bottom-up-model-method-and-results.html",
}
LEDGER = DATA / "construction-costs-2024-usd.csv"
CASES = [
    ("NREL US fixed-bottom", costs.FIXED, 1, True),
    ("NREL US floating", costs.FLOATING, 1, True),
    ("BVG UK reference", costs.UK, 2, False),
    ("IRENA global average", costs.WORLD, 3, False),
]


def items_chart():
    rows = []
    for i, (name, original) in enumerate(costs.ITEMS.items()):
        value = original * costs.CPI
        color = "g-tur" if name == "Turbine" else "g-soft" if name in costs.SOFT else "g-bos"
        label = f"{value:,.1f} ({costs.share(original):.1f}%)"
        rows.append((name, value, color, label, f"{name} {label}", i % 2 == 0))
    desc = (f"NREL fixed-bottom construction, {costs.FIXED:,.1f} in 2024 USD per kW. "
            "Excludes lease, financing and decommissioning. " + ", ".join(r[4] for r in rows))
    out = svg_open("f3", 474, "Figure 3. Fixed-bottom construction by item in 2024 USD per kW", desc)
    out += [f'<text class="c-ink" x="20" y="28" font-weight="700">Construction · {costs.FIXED:,.1f} in 2024 USD/kW</text>',
            '<text class="c-mut" x="20" y="51">Excludes lease, construction financing and decommissioning</text>']
    for x, label, style in [(22, "Turbine", "g-tur"), (180, "Balance of system", "g-bos"),
                            (440, "Contingencies, insurance, commissioning", "g-soft")]:
        out.append(f'<rect class="{style}" x="{x}" y="69" width="12" height="12"/>'
                   f'<text class="c-ink" x="{x + 18}" y="80">{label}</text>')
    out += hbar_rows(rows, 205, 640, 2000, 94, 28, range(0, 2001, 500), fmt)
    out += ['<text class="c-ink" x="420" y="466" text-anchor="middle">2024 USD per installed kW</text>',
            '</svg></div>']
    return "\n".join(out)


def comparison_chart():
    rows = []
    for name, value, _, verified in CASES:
        scope = "three exclusions verified" if verified else "fully adjusted cost not established"
        rows.append((name, value, "b-navy" if verified else "b-hatch", fmt(value, 1),
                     f"{name} {value:,.1f} in 2024 USD/kW, {scope}", False))
    out = svg_open("f4", 285, "Figure B1. Offshore wind capital in 2024 USD per installed kW",
                   ". ".join(row[4] for row in rows))
    out += ['<text class="c-ink" x="20" y="28" font-weight="700">Capital in 2024 USD per installed kW</text>',
            '<text class="c-mut" x="20" y="52">Solid bars exclude lease, construction financing and decommissioning.</text>',
            '<text class="c-mut" x="20" y="72">Outlined bars retain costs the sources do not separate.</text>']
    out += hbar_rows(rows, 190, 668, 8000, 92, 40, range(0, 8001, 2000), fmt)
    return "\n".join(out + ["</svg></div>"])


def uk_table():
    rows = ['<table id="table-b1">',
            '<caption>Table B1. BVG UK reference farm at the 2024 average exchange rate</caption>',
            '<thead><tr><th scope="col">Element</th><th scope="col">2024 GBP/MW</th>'
            '<th scope="col">2024 USD/kW</th><th scope="col">Share of capital</th></tr></thead>', '<tbody>']
    items = {**costs.UK_ITEMS, "Total capital cost": costs.UK_TOTAL, **costs.UK_OTHER}
    for name, amount in items.items():
        share = "outside total" if name in costs.UK_OTHER else f"{amount / costs.UK_TOTAL:.0%}"
        rows.append(f'<tr><th scope="row" class="t">{name}</th><td>{amount:,}</td>'
                    f'<td>{costs.uk_usd(amount):,.1f}</td><td>{share}</td></tr>')
    return "\n".join(rows + ["</tbody>", "</table>"])


def comparison_table():
    rows = ['<table id="table-b2">',
            '<caption>Table B2. Capital per installed kW in 2024 USD</caption>',
            '<thead><tr><th scope="col">Source and case</th><th scope="col">After identifiable deductions</th>'
            '<th scope="col">With all three exclusions verified</th></tr></thead>', '<tbody>']
    for name, value, ref, verified in CASES:
        strict = fmt(value, 1) if verified else "not established"
        rows.append(f'<tr><th scope="row" class="t">{name} '
                    f'<a href="sources-limits-and-series-map.html#ref-{ref}">[{ref}]</a></th>'
                    f'<td>{value:,.1f}</td><td>{strict}</td></tr>')
    return "\n".join(rows + ["</tbody>", "</table>"])


def replace_block(page, start, end, block):
    if page.count(start) != 1:
        raise ValueError(f"Expected one {start}")
    left = page.index(start)
    right = page.index(end, left) + len(end)
    return page[:left] + block + page[right:]


def outputs():
    result = {LEDGER: costs.ledger()}
    for key, make in [("1a", part_1a), ("1c", part_1c), ("1e", part_1e)]:
        canvas = make()
        result[ASSETS / f"offshore-wind-part-{key}.svg"] = canvas.svg(True)
        path = PAGES[key]
        start = '<figure id="figure-1">\n'
        page = replace_block(path.read_text(), start, "</svg>", start + canvas.svg(False).rstrip())
        if key != "1a":
            chart = items_chart() if key == "1c" else fig_capex(json.loads((DATA / "bottom-up-workflow-results.json").read_text()))
            start = '<figure id="figure-3">\n'
            page = replace_block(page, start, "</svg></div>", start + chart)
        result[path] = page
    page = PAGES["b"].read_text()
    for key, table in [("b1", uk_table()), ("b2", comparison_table())]:
        page = replace_block(page, f'<table id="table-{key}">', "</table>", table)
    start = '<figure id="figure-b1">\n'
    result[PAGES["b"]] = replace_block(page, start, "</svg></div>", start + comparison_chart())
    return result


if __name__ == "__main__":
    files = outputs()
    for path, text in files.items():
        path.write_text(text)
    subprocess.run(["node", "scripts/articles/wind1_png.js", *(p for p in files if p.suffix == ".svg")],
                   cwd=ROOT, check=True)
