"""Write the generated blocks of the riser wall article that need no engine: the default result of the page tool
(Table 1), Figure 1 and Table 2, from assets/data/riser-wall/existing-risers.csv.

Figure 1 places the worked case of the article among installed risers whose water depth, outside
diameter and wall are all printed in an open source, as water depth against wall-to-diameter ratio.
Published design cases are drawn as open markers. The page tool moves the reader's point
(#rw-you) with the axis data held on the SVG. No engine needed: standard library only.

    python3 scripts/articles/riser_wall_page.py          # rewrite the two blocks
    python3 scripts/articles/riser_wall_page.py --check  # fail if the page is stale
"""

import argparse
import csv
import html
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "content/blog/riser-wall-thickness-pressure-and-tension.html"
DATA = ROOT / "assets/data/riser-wall/existing-risers.csv"

# Worked case of the article: 10-3/4 in casing, 19.05 mm nominal wall, 1,400 m.
CASE = {"depth_m": 1400.0, "od_m": 0.27305, "wall_m": 0.01905}

W, H, L, R, T, B = 760, 400, 70, 560, 24, 340
X0, X1, Y0, Y1 = 0.0, 2500.0, 0.02, 0.12


def X(depth):
    return L + (depth - X0) / (X1 - X0) * (R - L)


def Y(ratio):
    return B - (ratio - Y0) / (Y1 - Y0) * (B - T)


def rows():
    with DATA.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def plotted(data):
    return [r for r in data if r["plotted"] == "yes"]


def ratio(r):
    return float(r["wall_m"]) / float(r["od_m"])


def marker(r, x, y):
    tip = html.escape(f"{r['asset']}: {float(r['water_depth_m']):,.0f} m, OD {float(r['od_m']) * 1000:.1f} mm, "
                      f"wall {float(r['wall_m']) * 1000:.2f} mm, wall/D {ratio(r):.4f}")
    if r["kind"] != "installed":
        shape = (f'<path class="m-open" d="M{x:.1f},{y - 6:.1f} L{x + 6:.1f},{y:.1f} L{x:.1f},{y + 6:.1f} '
                 f'L{x - 6:.1f},{y:.1f} Z"/>')
    elif r["riser_type"] == "TTR":
        shape = f'<circle class="m-s1" cx="{x:.1f}" cy="{y:.1f}" r="5.5"/>'
    else:
        shape = f'<rect class="m-s2" x="{x - 5:.1f}" y="{y - 5:.1f}" width="10" height="10"/>'
    return f"<g><title>{tip}</title>{shape}</g>"


def figure(data):
    pts = plotted(data)
    installed = [r for r in pts if r["kind"] == "installed"]
    ratios = [ratio(r) for r in installed]
    case_ratio = CASE["wall_m"] / CASE["od_m"]
    out = [f'<svg id="figure-1-svg" class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="f1-t f1-d" '
           f'data-l="{L}" data-r="{R}" data-t="{T}" data-b="{B}" data-x0="{X0:g}" data-x1="{X1:g}" '
           f'data-y0="{Y0:g}" data-y1="{Y1:g}" xmlns="http://www.w3.org/2000/svg" '
           'font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13">']
    out.append('<title id="f1-t">Figure 1. Water depth against wall-to-diameter ratio: the worked case among '
               f'{len(installed)} installed risers</title>')
    desc = "; ".join(f"{r['asset']} {float(r['water_depth_m']):,.0f} m, {ratio(r):.4f}" for r in pts)
    out.append(f'<desc id="f1-d">Worked case {CASE["depth_m"]:,.0f} m, {case_ratio:.4f}. Installed risers range '
               f'{min(ratios):.4f} to {max(ratios):.4f}. {html.escape(desc)}.</desc>')
    out.append(f'<rect class="c-bg" width="{W}" height="{H}"/>')
    for k in range(6):
        v = Y0 + k * 0.02
        out.append(f'<line class="c-grid" x1="{L}" x2="{R}" y1="{Y(v):.1f}" y2="{Y(v):.1f}"/>')
        out.append(f'<text class="c-mut" x="{L - 8}" y="{Y(v) + 4:.1f}" text-anchor="end">{v:.2f}</text>')
    for d in range(0, 2501, 500):
        out.append(f'<text class="c-mut" x="{X(d):.1f}" y="{B + 18}" text-anchor="middle">{d:,}</text>')
    out.append(f'<text class="c-ink" x="{(L + R) / 2:.0f}" y="{B + 42}" text-anchor="middle">Water depth (m)</text>')
    out.append(f'<text class="c-ink" x="16" y="{(T + B) / 2:.0f}" text-anchor="middle" '
               f'transform="rotate(-90 16 {(T + B) / 2:.0f})">Wall / outside diameter</text>')
    for r in pts:
        out.append(marker(r, X(float(r["water_depth_m"])), Y(ratio(r))))
    cx, cy = X(CASE["depth_m"]), Y(case_ratio)
    out.append(f'<g><title>This article: {CASE["depth_m"]:,.0f} m, 19.05 mm wall on 273.05 mm, wall/D '
               f'{case_ratio:.4f}</title><path class="m-case" d="M{cx:.1f},{cy - 9:.1f} L{cx + 8:.1f},{cy + 6:.1f} '
               f'L{cx - 8:.1f},{cy + 6:.1f} Z"/></g>')
    out.append(f'<text class="c-ink c-halo" x="{cx + 12:.1f}" y="{cy - 8:.1f}">This article, {case_ratio:.3f}</text>')
    out.append(f'<g id="rw-you" transform="translate({cx:.1f} {cy:.1f})"><title id="rw-you-title">Your riser: the '
               'worked case until you change the inputs</title><circle class="m-you" r="11"/>'
               '<line class="m-you" x1="-15" x2="15" y1="0" y2="0"/><line class="m-you" x1="0" x2="0" y1="-15" y2="15"/></g>')
    lx, ly = R + 22, T + 20
    legend = [('<circle class="m-s1" cx="0" cy="-4" r="5.5"/>', "Installed TTR"),
              ('<rect class="m-s2" x="-5" y="-9" width="10" height="10"/>', "Installed SCR"),
              ('<path class="m-open" d="M0,-10 L6,-4 L0,2 L-6,-4 Z"/>', "Published design case"),
              ('<path class="m-case" d="M0,-13 L8,2 L-8,2 Z"/>', "This article"),
              ('<circle class="m-you" cx="0" cy="-4" r="8"/>', "Your riser (tool)")]
    for i, (shape, label) in enumerate(legend):
        y = ly + i * 24
        out.append(f'<g transform="translate({lx} {y})">{shape}</g>')
        out.append(f'<text class="c-ink" x="{lx + 14}" y="{y}">{label}</text>')
    out.append("</svg>")
    return ('<figure id="figure-1">\n<div class="fig-scroll">' + "\n".join(out) + "</div>\n"
            '<figcaption><p class="fig-title">Figure 1. Where the worked case lies among installed risers: water depth '
            "against wall-to-diameter ratio</p>"
            f"{len(installed)} installed Gulf of Mexico risers with depth, diameter and wall printed in open "
            f"paper abstracts (wall/D {min(ratios):.3f} to {max(ratios):.3f}), {len(pts) - len(installed)} published "
            "design cases, the worked case and the reader's riser from the tool. Geometry only: the sources rarely give "
            "the grade, the design pressure or the code, so a point says nothing about the safety of that riser. Data and "
            "sources: Table 2 and <code>assets/data/riser-wall/existing-risers.csv</code>.</figcaption>\n</figure>\n"
            '<p id="rw-offchart" class="tnote" aria-live="polite"></p>')


def table(data):
    head = ("<table>\n<caption>Table 2. Risers found in open sources, read 31 December 2026</caption>\n<thead><tr>"
            '<th class="t">Riser</th><th class="t">Type</th><th>Water depth (m)</th><th>OD (mm)</th><th>Wall (mm)</th>'
            '<th>Wall / OD</th><th class="t">Grade; pressure as printed</th><th class="t">On Figure 1</th>'
            '<th class="t">Source</th></tr></thead>\n<tbody>')
    body = []
    for r in data:
        def num(k, scale=1.0, digits=1):
            return f"{float(r[k]) * scale:,.{digits}f}" if r[k] else "not stated"
        rat = f"{ratio(r):.4f}" if r["wall_m"] and r["od_m"] else "–"
        od = num("od_m", 1000, 1) + (" (nominal)" if "nominal size" in r["notes"] else "")
        extra = "; ".join(x for x in (r["grade"], r["design_pressure_as_printed"]) if x) or "–"
        src = html.escape(r["source_title"])
        link = f'<a href="{html.escape(r["source_url"])}">{src}</a>'
        kind = r["riser_type"] + ("" if r["kind"] == "installed" else ", design case")
        body.append(f'<tr><td>{html.escape(r["asset"])}</td><td class="t">{html.escape(kind)}</td>'
                    f'<td>{num("water_depth_m", 1, 0)}</td><td>{od}</td><td>{num("wall_m", 1000, 2)}</td><td>{rat}</td>'
                    f'<td class="t">{html.escape(extra)}</td><td class="t">{r["plotted"]}</td><td class="t">{link}</td></tr>')
    pts = plotted(data)
    installed = [r for r in pts if r["kind"] == "installed"]
    note = (f'<p class="tnote">{len(data)} rows: {len(installed)} installed risers with all three values (on Figure 1), '
            f'{sum(r["kind"] == "installed" for r in data) - len(installed)} installed risers with two of the three, and '
            f'{len(pts) - len(installed)} published design cases. Every value is as printed, converted at 1 ft = 0.3048 m and '
            "1 in = 25.4 mm. No wall was estimated and no value was read off a figure. \"Nominal\" marks an OD that the "
            "source gives only as a nominal pipe size, taken as the ASME B36.10 outside diameter. The OTC, SPE and OMAE "
            "abstracts were read in the OpenAlex record of each DOI, because the publisher pages refuse automated reads; "
            "their values are not yet confirmed on the publisher page. Water depth of the two Auger rows is from OTC 7617, "
            "the Auger well-system paper.</p>")
    return head + "\n" + "\n".join(body) + "\n</tbody>\n</table>\n" + note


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
    while n <= math.floor(x["od_m"] * 1000 * 0.4 * 100):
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


def tool_default():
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
    return (f'<p id="rw-answer" class="answer" aria-live="polite">{sentence}</p>\n<div class="tbl-scroll"><table>\n'
            "<caption>Table 1. Your riser through the three checks (utilisation; above 1.000 fails)</caption>\n"
            '<thead><tr><th>Check</th><th class="t">Section</th><th>Utilisation</th><th class="t">Result</th></tr></thead>\n'
            f'<tbody id="rw-rows">{rows}</tbody>\n</table></div>\n<p id="rw-lightest" class="tnote">{detail}</p>')


def blocks(data):
    yield "tool-default", tool_default()
    yield "figure-fleet", figure(data)
    yield "table-fleet", table(data)


def render(text, data):
    for name, body in blocks(data):
        start, end = f"<!-- gen:{name} -->", f"<!-- /gen:{name} -->"
        if text.count(start) != 1 or text.count(end) != 1:
            raise ValueError(f"Expected one {name} block")
        left, rest = text.split(start)
        _, right = rest.split(end)
        text = f"{left}{start}\n{body}\n{end}{right}"
    return text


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
