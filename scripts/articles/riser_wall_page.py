"""Rebuild the riser screen, common chart and source register without digitalmodel.

Run python3 scripts/articles/riser_wall_page.py [--check]. The browser filters
the chart by the same kind keys as Table 2. Its examples are checked against JS.
"""
import argparse
import csv
from html import escape
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "content/blog/riser-wall-thickness-pressure-and-tension.html"
DATA = ROOT / "assets/data/riser-wall/existing-risers.csv"

KINDS = {
    "scr": "Steel catenary riser, single pipe",
    "pip": "Steel catenary riser, pipe-in-pipe",
    "single": "Top-tensioned production riser, single casing",
    "dual": "Top-tensioned production riser, dual casing",
    "marine": "Drilling riser, low-pressure marine",
    "surface": "Drilling riser, high-pressure surface stack",
    "hybrid": "Hybrid or free-standing riser",
    "scr-unknown": "SCR, construction not stated",
    "ttr-unknown": "Production TTR, casing count not stated",
}

# These are invented, independent pipe sections. No loads come from a fleet point.
# Pipe, service, OD and nominal wall (mm), depth (m), net pressure (MPa),
# effective tension (kN), applicable component checks.
EXAMPLES = {
    "scr": ("flowline", "export oil", 406.4, 25.4, 3000, 12, 5000, (0, 1, 2)),
    "pip": ("carrier pipe", "production", 406.4, 19.05, 2000, 0, 0, (1,)),
    "single": ("outer casing", "production", 273.05, 19.05, 1400, 34.5, 2121.27, (0, 1, 2)),
    "dual": ("inner casing", "production", 244.475, 16, 1500, 35, 1200, (0, 2)),
    "marine": ("riser main tube", "drilling", 533.4, 15.875, 800, 2, 2200, (0, 1)),
    "surface": ("riser main tube", "drilling", 339.725, 25.4, 1800, 45, 3500, (0, 2)),
    "hybrid": ("riser main tube", "export gas", 508, 25.4, 2200, 0, 0, (1,)),
}


def rows():
    with DATA.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def ratio(r):
    return float(r["wall_m"]) / float(r["od_m"])


def geometry(r):
    return all(r[k] for k in ("water_depth_m", "od_m", "wall_m"))


def pressure_shape(r):
    # Only explicit design pressures or ratings select a symbol.
    if not r["pressure_psi"]:
        return '<circle class="unknown" r="5"/>'
    if r["pressure_psi"] == "1950":
        return '<path class="design" d="M0,-7L6,5H-6Z"/>'
    if r["pressure_psi"] == "3000":
        return '<path class="low" d="M-5,-5h10v10h-10Z"/>'
    if r["pressure_psi"] == "6000":
        return '<path class="high" d="M0,-7L7,0 0,7 -7,0Z"/>'
    raise ValueError(f'Add a pressure symbol and legend for {r["asset"]}')


def figure(data):
    pts = [r for r in data if geometry(r)]
    left, right, top, bottom = 65, 575, 20, 300

    def x(depth):
        return left + depth / 5000 * (right - left)

    def y(value):
        return bottom - value / .12 * (bottom - top)

    out = ['<figure id="figure-1">',
           '<figcaption><p class="fig-title">Figure 1. Water depth and nominal wall / OD</p>'
           '<span id="rw-chart-name">Single-casing production TTR</span></figcaption>',
           '<div class="chart-controls"><label><input type="checkbox" id="rw-all"> All kinds</label>'
           '<label><input type="checkbox" id="rw-match"> Match use and pipe only</label></div>',
           f'<svg id="figure-1-svg" class="chart" viewBox="0 0 610 356" role="img" aria-labelledby="f1-t f1-d" '
           f'data-l="{left}" data-r="{right}" data-t="{top}" data-b="{bottom}" data-x0="0" data-x1="5000" '
           'data-y0="0" data-y1="0.12" xmlns="http://www.w3.org/2000/svg" font-family="system-ui" font-size="17">',
           '<title id="f1-t">Water depth in metres against nominal wall divided by outside diameter</title>',
           '<desc id="f1-d">Crosshair for the entered pipe. <a href="#rw-fleet">Table 2</a> gives the points, pressure basis and sources.</desc>',
           '<rect class="c-bg" width="610" height="356"/>']
    for k in range(7):
        v = k * .02
        out.append(f'<line class="c-grid" x1="{left}" x2="{right}" y1="{y(v):.1f}" y2="{y(v):.1f}"/>'
                   f'<text class="c-mut" x="{left-9}" y="{y(v)+6:.1f}" text-anchor="end">{v:.2f}</text>')
    for d in range(0, 5001, 1000):
        out.append(f'<text class="c-mut" x="{x(d):.1f}" y="324" text-anchor="middle">{d:,}</text>')
    out.append('<text class="c-ink" x="320" y="348" text-anchor="middle">Water depth (m)</text>')
    for r in pts:
        depth = float(r["water_depth_m"])
        wall = float(r["wall_m"]) * 1000
        tip = escape(f'{KINDS[r["riser_type"]]} · {r["asset"]} ({r["kind"]}) · {r["service"]} · {r["pipe"]} · {depth:,.1f} m · '
                     f'OD {float(r["od_m"]) * 1000:g} mm · wall {wall:.3f} mm · '
                     f'wall/OD {ratio(r):.4f} · design or rating {r["design_pressure_as_printed"]}')
        hidden = '' if r["riser_type"] == 'single' else ' hidden=""'
        status = "field" if r["kind"] == "installed" else "study"
        out.append(f'<g data-kind="{r["riser_type"]}" data-pressure="{r["pressure_psi"]}" '
                   f'data-service="{escape(r["service"])}" data-pipe="{escape(r["pipe"])}" class="{status}" '
                   f'transform="translate({x(depth):.1f} {y(ratio(r)):.1f})"{hidden}>'
                   f'<title>{tip}</title>{pressure_shape(r)}</g>')
    cx, cy = x(DEFAULT["depth_m"]), y(DEFAULT["wall_mm"] / 1000 / DEFAULT["od_m"])
    out.extend([f'<g id="rw-you" transform="translate({cx:.1f} {cy:.1f})"><title id="rw-you-title">Worked case</title>'
                '<circle class="m-you" r="10"/><path class="m-you" d="M-14,0H14M0,-14V14"/></g></svg>',
                '<div class="legend"><span>⊕ Entered pipe</span><span>○ Design or rating not stated</span>'
                '<span class="design">▲ 1,950 psi design</span>'
                '<span class="low">■ 3,000 psi rating</span><span class="high">◆ 6,000 psi rating</span></div>',
                '<p class="tnote">Solid marks show installed pipes. Outlines show studies or drilling plans. '
                'Single-source values are assumed. Operating limits and shut-in loads stay separate.</p>',
                '<p id="rw-count" class="tnote" aria-live="polite">See <a href="#rw-fleet">Table 2</a> for the sources.</p>',
                '<p id="rw-offchart" class="tnote" aria-live="polite"></p>'
                '<button type="button" id="rw-show" aria-expanded="false" aria-controls="rw-points">Read point values</button> '
                '<a id="rw-source" href="#rw-fleet">Open source table</a><ul id="rw-points" hidden></ul></figure>'])
    return "\n".join(out)


def table(data):
    pts = [r for r in data if geometry(r)]
    installed = [r for r in pts if r["kind"] == "installed"]
    ratios = [ratio(r) for r in installed]
    unlisted = {r["riser_type"] for r in data} - KINDS.keys()
    if unlisted:
        raise ValueError(f"Missing riser group: {unlisted}")
    out = ['<table id="rw-fleet"><caption>Table 2. Pipe records by riser kind, 31 December 2026</caption>',
           '<thead><tr><th>Riser, use and pipe</th><th>Depth and dimensions</th>'
           '<th>Grade, pressure and tension</th><th>Source and scope</th></tr></thead>']
    for kind, label in KINDS.items():
        group = [r for r in data if r["riser_type"] == kind]
        out.append(f'<tbody id="fleet-{kind}"><tr><th colspan="4" scope="rowgroup">{label} · {len(group)} '
                   f'{"row" if len(group) == 1 else "rows"} · {sum(geometry(r) for r in group)} plotted</th></tr>')
        for r in group:
            def unit(k, suffix, scale=1):
                if not r[k]:
                    return "not stated"
                return f"{float(r[k]) * scale:,.5f}".rstrip("0").rstrip(".") + " " + suffix

            dimensions = [f'Depth {unit("water_depth_m", "m")}']
            if r["od_m"]:
                dimensions.append(f'OD {unit("od_m", "mm", 1000)}')
                if r["kind"] in ("drilling plan", "installed"):
                    dimensions[-1] += f' ({float(r["od_m"]) / .0254:g} in)'
            else:
                if r["od_as_printed"] != 'not stated':
                    dimensions.append(escape(r["od_as_printed"]))
                dimensions.append("OD not stated")
            dimensions.append(f'<strong>Wall {unit("wall_m", "mm", 1000)}</strong>')
            if geometry(r):
                dimensions.append(f'Wall/OD {ratio(r):.4f}')
            source = escape(r["source_title"])
            if r["publisher_page_opened"] == "no":
                source = source.rsplit("(", 1)[-1].rstrip(")")
            link = f'<a href="{escape(r["text_read_at"])}">{source}</a>'
            if r["publisher_page_opened"] == "no":
                link += ' (OpenAlex abstract, publisher unconfirmed)'
            pressure = escape(r["design_pressure_as_printed"])
            rating = [f'Grade {escape(r["grade"])}', 'Design or rating not stated' if pressure == "not stated" else pressure]
            if r["other_pressure"]:
                rating.append(escape(r["other_pressure"]))
            rating.append(f'Tension {escape(r["tension_as_printed"])}')
            out.append(f'<tr><td><strong>{escape(r["asset"])}</strong> ({r["kind"]})'
                       f'<br><em>Use</em> {escape(r["service"])}<br><em>Pipe</em> {escape(r["pipe"])}</td>'
                       f'<td>{"<br>".join(dimensions)}</td><td>{"<br>".join(rating)}</td>'
                       f'<td>{link} {escape(r["notes"])}</td></tr>')
        out.append('</tbody>')
    out.append('</table>')
    note = (f'{len(data)} records, {len(pts)} plotted. The worked case ratio, {DEFAULT["wall_mm"]/1000/DEFAULT["od_m"]:.3f}, '
            f'is above the {len(installed)} installed pipe records plotted ({min(ratios):.3f} to {max(ratios):.3f}). '
            'A riser can have several strings. Why the example is thicker than the installed risers is not established. '
            'The same case under the 2RD strategy passes at 15.11 mm (wall/D 0.055) in <a href="#table-7">Table 7</a>.')
    return f'<p>{note}</p>\n<div class="tbl-scroll" tabindex="0">' + "\n".join(out) + '</div>'


def examples():
    for kind, (pipe, use, od, wall, depth, pressure, tension, indices) in EXAMPLES.items():
        x = dict(DEFAULT, od_m=od/1000, wall_mm=wall, depth_m=depth, pressure_mpa=pressure, tension_kn=tension)
        checks = tool_check(x)["checks"]
        values = ", ".join(f'{("burst", "empty collapse", "pressure with tension")[i]} {checks[i][2]:.3f}'
                           for i in indices)
        load = f"{pressure} MPa net internal pressure"
        if 2 in indices:
            load += f" and {tension} kN effective tension"
        result = f' First wall in the screen {lightest(x):.2f} mm.' if len(indices) == 3 else ' Component only.'
        yield "example-" + kind, (
            f'<p class="example" data-example="{kind}" data-pipe="{pipe}" data-use="{use}" data-od="{od}" '
            f'data-wall="{wall}" data-depth="{depth}" data-pressure="{pressure}" data-tension="{tension}">'
            f'<strong>Assumed {use} case.</strong> The {pipe} has a {od} mm OD and a {wall} mm wall. '
            f'At {depth} m with {load}, '
            f'the screen gives {values}.{result}</p>')


# ---------------------------------------------------------------- page tool, worked case
# The result the page shows before any script runs. Same equations and wording as
# assets/js/riser-wall-engine.js; tests/js/riser-wall-tool.test.js checks they agree.

DEFAULT = {"od_m": 0.27305, "wall_mm": 19.05, "smys": 448.16, "smts": 530.9, "depth_m": 1400.0,
           "pressure_mpa": 34.5, "tension_kn": 2121.27}


def tool_check(x):
    d, t = x["od_m"], (x["wall_mm"] - 1.0) / 1000
    s = x["smys"] + x["smts"]
    pb = 0.45 * s * math.log(d / (d - 2 * t)) if d / t <= 15 else 0.90 * s * t / (d - t)
    burst = x["pressure_mpa"] / (0.80 * 0.75 * pb)
    py = 2 * x["smys"] * t / d
    pe = 2 * 207000 * (t / d) ** 3 / (1 - 0.3 ** 2)
    pc = py * pe / math.sqrt(py ** 2 + pe ** 2)
    collapse = 1025 * 9.81 * x["depth_m"] / 1e6 / (0.7 * pc)
    ty = x["smys"] * 1e6 * math.pi * (d - t) * t / 1000
    combined = math.sqrt((x["pressure_mpa"] / pb) ** 2 + (x["tension_kn"] / ty) ** 2) / 0.90
    checks = [("Burst", "top", burst), ("Collapse, empty casing", "wellhead", collapse),
              ("Pressure with tension", "top", combined)]
    return {"t_mm": t * 1000, "d_over_t": d / t, "pb": pb, "pc": pc, "ty": ty, "checks": checks,
            "passes": all(u <= 1 + 1e-9 for _, _, u in checks)}


def lightest(x):
    n = 200
    while n <= math.floor(min(x["od_m"] * 1000 * 0.4, 251) * 100):
        if tool_check(dict(x, wall_mm=n / 100))["passes"]:
            return n / 100
        n += 1
    return None


def wall_text(w):
    """The wall as typed, as wallText() of the engine: 2 to 10 decimals, as many as the value needs."""
    for d in range(2, 10):
        if float(f"{w:.{d}f}") == w:
            return f"{w:,.{d}f}"
    return f"{w:,.10f}"


def tool_default(data):
    x = DEFAULT
    r = tool_check(x)
    light = lightest(x)
    name, where, u = max(r["checks"], key=lambda c: c[2])
    verdict = "passes all three checks; the highest is" if r["passes"] else "fails; the highest check is"
    sentence = (f"The {wall_text(x['wall_mm'])} mm wall {verdict} {name.lower()} at the {where}, {u:,.3f}, and the "
                f"lightest wall that passes, to 0.01 mm, is {light:,.2f} mm.")
    pick = ' class="pick"'
    rows = "".join(
        f'<tr{pick if c[2] == u else ""}><td>{c[0]}</td><td class="t">{c[1]}</td><td>{c[2]:,.3f}</td>'
        f'<td class="t">{"passes" if c[2] <= 1 + 1e-9 else "fails"}</td></tr>' for c in r["checks"])
    detail = (f"Assumed grade values: SMYS {x['smys']:,.2f} and SMTS {x['smts']:,.2f} MPa; checked wall {r['t_mm']:,.2f} mm "
              f"(1.0 mm allowance off, no mill under-tolerance); D/t {r['d_over_t']:,.2f}; burst pressure "
              f"{r['pb']:,.2f} MPa; collapse pressure {r['pc']:,.2f} MPa; yield tension {r['ty']:,.0f} kN. Lightest "
              f"passing wall: {light:,.2f} mm, with the same tension.")
    return (f'<p id="rw-answer" class="answer" aria-live="polite">{sentence}</p>\n{figure(data)}\n<div id="rw-results" class="tbl-scroll"><table id="table-1">\n'
            "<caption>Table 1. Pipe checks against a limit of 1.000</caption>\n"
            '<thead><tr><th>Check</th><th class="t">Section</th><th>Utilisation</th><th class="t">Result</th></tr></thead>\n'
            f'<tbody id="rw-rows">{rows}</tbody>\n</table></div>\n<p id="rw-lightest" class="tnote">{detail}</p>')


# Reported nominal walls by riser pipe, for the shared range bars. Tubing is kept apart
# from the casings it sits in; records without a stated wall are left out.
WALL_GROUPS = (
    ("Production riser casings", lambda r: r["riser_type"] in ("single", "dual", "ttr-unknown") and r["pipe"] != "tubing"),
    ("Production riser tubing", lambda r: r["riser_type"] in ("single", "dual", "ttr-unknown") and r["pipe"] == "tubing"),
    ("Drilling riser pipes", lambda r: r["riser_type"] in ("surface", "marine")),
    ("Steel catenary risers", lambda r: r["riser_type"] in ("scr", "pip", "scr-unknown")),
)


def wall_ranges(data):
    rows = []
    for label, keep in WALL_GROUPS:
        walls = sorted(float(r["wall_m"]) * 1000 for r in data if r["wall_m"] and keep(r))
        n = len(walls)
        median = (walls[(n - 1) // 2] + walls[n // 2]) / 2
        rows.append({"label": label, "low": round(walls[0], 2), "median": round(median, 2),
                     "high": round(walls[-1], 2), "source": f"{n} records with a stated wall, Appendix A",
                     "year": max(int(r["date_read"][:4]) for r in data)})
    return rows


def range_walls(data):
    import json
    body = json.dumps({"title": "Reported nominal walls by riser pipe", "unit": "mm", "rows": wall_ranges(data)},
                      ensure_ascii=False, indent=1)
    return f'<script type="application/json" data-article-part="range">\n{body}\n</script>'


def blocks(data):
    yield "tool-default", tool_default(data)
    yield "range-walls", range_walls(data)
    yield from examples()
    yield "table-fleet", table(data)


def render(text, data):
    for name, body in blocks(data):
        start, end = f"<!-- gen:{name} -->", f"<!-- /gen:{name} -->"
        if text.count(start) != 1 or text.count(end) != 1:
            raise ValueError(f"Expected one {name} block")
        left, rest = text.split(start)
        _, right = rest.split(end)
        text = f"{left}{start}\n{body}\n{end}{right}"
    body = text.split('<article id="article">')[1].split("</article>")[0]
    body = re.sub(r"<(svg|script|style)\b.*?</\1>", " ", body, flags=re.S)
    count = sum(bool(re.search(r"\w", w)) for w in re.sub(r"<[^>]+>", " ", body).split())
    return re.sub(r'"wordCount": "\d+"', f'"wordCount": "{count}"', text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if the page is stale")
    args = parser.parse_args()
    text = PAGE.read_text(encoding="utf-8")
    new = render(text, rows())
    if args.check:
        if new != text:
            raise SystemExit(f"Stale: {PAGE.relative_to(ROOT)}")
        return
    PAGE.write_text(new, encoding="utf-8")


if __name__ == "__main__":
    main()
