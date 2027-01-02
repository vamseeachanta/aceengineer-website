"""Fill the generated blocks of the drilling riser article from its data files.

Usage: uv run --no-project python scripts/drilling_riser_series.py [--check]
Data: assets/articles/drilling-riser-analysis/data/ (copied from digitalmodel,
docs/domains/risers/operations-envelope/). Standard library only.
"""

import csv
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "assets/articles/drilling-riser-analysis/data"
PAGE = ROOT / "content/blog/drilling-riser-analysis-operations-and-limits.html"
MODES = (("survival", "r-sur"), ("connected", "r-con"), ("drilling", "r-dri"))
PROFILES = (("background", "background current"), ("loop_current", "Loop Current eddy"))
ICONS = {  # hull x, riser foot (x, y) or None, stack on seabed, extra marks
    "transit": (30, None, False, "go"),
    "position": (36, None, False, "hold"),
    "run": (36, (36, 46), False, "stack"),
    "drill": (36, (36, 52), True, "pipe"),
    "connected": (42, (36, 52), True, ""),
    "disconnect": (50, (46, 42), True, ""),
    "hang": (36, (33, 42), True, "wave"),
    "return": (46, None, False, "back"),
    "loop": (36, (36, 52), True, "current"),
}


def n(value, digits=1):
    return f"{value:.{digits}f}"


def svg_open(key, width, height, title, desc):
    return (
        f'<div class="fig-scroll"><svg class="chart" viewBox="0 0 {width} {height}" role="img" '
        f'aria-labelledby="{key}-t {key}-d" xmlns="http://www.w3.org/2000/svg" '
        f'font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13">\n'
        f'<title id="{key}-t">{html.escape(title)}</title>\n<desc id="{key}-d">{html.escape(desc)}</desc>\n'
        f'<rect class="c-bg" width="{width}" height="{height}"/>'
    )


def label(x, y, text, cls="c-ink", anchor="start", extra=""):
    return f'<text class="{cls}" x="{n(x)}" y="{n(y)}" text-anchor="{anchor}"{extra}>{html.escape(text)}</text>'


def envelope_figure(data):
    title = "Figure 1. Offset windows of a generic riser by operation, in two water depths and two currents"
    out = [svg_open("f1", 820, 655, title,
                    "Four panels. Each shows the allowed vessel offset against surface current for drilling, "
                    "connected without drilling, and survival. The drilling window closes first as current rises, "
                    "and it closes at a lower speed in the Loop Current profile.")]
    for r, depth in enumerate(("1500", "3000")):
        for c, (profile, words) in enumerate(PROFILES):
            x0, y0, w, h = 58 + c * 400, 62 + r * 325, 340, 225
            windows = data["depths"][depth]["envelopes"][profile]["windows"]
            currents = data["currents_m_s"]

            def px(v):
                return x0 + (v + 10) / 20 * w

            def py(v):
                return y0 + h - v / 2.25 * h

            out.append(label(x0, y0 - 14, f"{int(depth):,} m, {words}", extra=' font-weight="700" font-size="14"'))
            for tick in (0, 0.5, 1, 1.5, 2):
                out.append(f'<line class="c-grid" x1="{x0}" x2="{x0 + w}" y1="{n(py(tick))}" y2="{n(py(tick))}"/>')
                out.append(label(x0 - 8, py(tick) + 4, f"{tick:g}", "c-mut", "end"))
            for mode, cls in MODES:
                rows = [(u, row) for u, row in zip(currents, windows[mode]) if row["low_pct"] is not None]
                points = [(px(row["low_pct"]), py(u)) for u, row in rows]
                points += [(px(row["high_pct"]), py(u)) for u, row in reversed(rows)]
                path = " ".join(f"{n(x)},{n(y)}" for x, y in points)
                top, low, high = rows[-1][0], rows[0][1]["low_pct"], rows[0][1]["high_pct"]
                out.append(f'<g class="pt"><title>{mode}: {low} to {high} % of depth in still water; '
                           f'window exists up to {top} m/s</title><polygon class="{cls}" points="{path}"/></g>')
            for tick in range(-10, 11, 5):
                out.append(f'<line class="c-grid" x1="{n(px(tick))}" x2="{n(px(tick))}" y1="{y0 + h}" y2="{y0 + h + 5}"/>')
                out.append(label(px(tick), y0 + h + 19, f"{tick}", "c-mut", "middle"))
            out.append(f'<line class="c-base" x1="{x0}" x2="{x0 + w}" y1="{y0 + h}" y2="{y0 + h}"/>')
            out.append(label(x0 + w / 2, y0 + h + 37, "Vessel offset, % of water depth (+ is down-current)", "c-mut", "middle"))
            out.append(label(px(0), py(0.12), "Drilling", "t-on", "middle", ' font-weight="700"'))
            wide = windows["connected"][0]["low_pct"]
            out.append(label((px(wide) + px(windows["drilling"][0]["low_pct"])) / 2, py(0.12), "Connected" if wide < -6 else "Conn.", "t-mid", "middle", ' font-size="11.5"'))
            out.append(f'<circle class="env-point" data-panel="{depth}-{profile}" data-box="{x0} {y0} {w} {h}" '
                       f'cx="{n(px(0))}" cy="{n(py(0))}" r="6" visibility="hidden"/>')
    out.append(label(58, 24, "Surface current, m/s", "c-mut"))
    for i, (cls, word) in enumerate((("r-dri", "Drilling"), ("r-con", "Connected, not drilling"), ("r-sur", "Survival"))):
        x = 330 + (0, 100, 285)[i]
        out.append(f'<rect class="{cls}" x="{x}" y="13" width="14" height="14"/>' + label(x + 20, 25, word))
    return "\n".join(out) + "\n</svg></div>\n" + (
        f'<figcaption><p class="fig-title">{title}</p>\n'
        "Generic 21 in riser, 1,440 kg/m³ (12 lb/gal) mud, top tension at the calculated minimum with one of six "
        "tensioners lost. 1 m/s is 1.94 knots. Each window is the widest run of offsets inside all five limits of "
        "Table 2. Illustrative; not for use on a rig.</figcaption>"
    )


def timeline_figure(data):
    title = "Figure 2. Time from loss of position to the point of disconnect, by scenario"
    out = [svg_open("f2", 820, 612, title,
                    "Bars for five scenarios in 1,500 m and 3,000 m of water. Each bar shows the time before the yellow "
                    "circle, the preparation time and the disconnect sequence, ending where the riser reaches a limit.")]
    x0, scale = 220, 0.82
    for i, (cls, word) in enumerate((("tl-free", "Before the yellow circle"), ("tl-yellow", "Yellow: prepare"),
                                     ("tl-red", "Red: disconnect sequence"))):
        x = (220, 410, 560)[i]
        out.append(f'<rect class="{cls}" x="{x}" y="12" width="14" height="14"/>' + label(x + 20, 24, word))
    y = 44
    for depth in ("1500", "3000"):
        out.append(label(12, y + 14, f"{int(depth):,} m of water", extra=' font-weight="700" font-size="14"'))
        y += 24
        for name, row in data["depths"][depth]["station_loss"].items():
            end, red, yellow = row["disconnect_time_s"], row["red_time_s"], row["yellow_time_s"]
            out.append(f'<g class="tl-row" data-depth="{depth}" data-scenario="{name}" data-x0="{x0}" data-scale="{scale}">')
            out.append(label(x0 - 10, y + 15, row["label"].replace("Drift-off in a ", "Drift-off, ").replace("Drift-off in ", "Drift-off, "), anchor="end"))
            for cls, a, b in (("tl-free", 0, yellow), ("tl-yellow", yellow, red), ("tl-red", red, end)):
                out.append(f'<rect class="{cls}" x="{n(x0 + a * scale)}" y="{y + 2}" width="{n((b - a) * scale)}" height="18"/>')
            out.append(label(x0, y + 35, f'Yellow {row["yellow_offset_m"]:.0f} m, red {row["red_offset_m"]:.0f} m, '
                             f'limit {row["disconnect_offset_m"]:.0f} m at {end:.0f} s', "c-mut tl-note", extra=' font-size="12"'))
            out.append("</g>")
            y += 45
        y += 10
    for tick in range(0, 701, 100):
        out.append(f'<line class="c-grid" x1="{n(x0 + tick * scale)}" x2="{n(x0 + tick * scale)}" y1="{y - 6}" y2="{y}"/>')
        out.append(label(x0 + tick * scale, y + 15, str(tick), "c-mut", "middle"))
    out.append(f'<line class="c-base" x1="{x0}" x2="{n(x0 + 700 * scale)}" y1="{y - 6}" y2="{y - 6}"/>')
    out.append(label(x0 + 350 * scale, y + 33, "Seconds after thrust is lost, or after the thruster fault starts", "c-mut", "middle"))
    return "\n".join(out) + "\n</svg></div>\n" + (
        f'<figcaption><p class="fig-title">{title}</p>\n'
        "Generic 100,000 t drillship. The bar ends where the survival limits are reached. The red circle is 60 s before "
        "that point and the yellow circle 60 s before the red. Weather for each row is in Table 3. Illustrative; not for "
        "use on a rig.</figcaption>"
    )


def hang_off_figure(data):
    title = "Figure 3. Heave amplitude that takes a hung-off riser to zero tension"
    out = [svg_open("f3", 820, 360, title,
                    "Two lines against wave period from 5 to 16 seconds. The 3,000 m riser allows about half the heave "
                    "of the 1,500 m riser at 8 seconds.")]
    x0, y0, w, h = 62, 44, 640, 250

    def px(v):
        return x0 + (v - 5) / 11 * w

    def py(v):
        return y0 + h - v / 10 * h

    out.append(label(12, 22, "Heave amplitude at the rig floor, m", "c-mut"))
    for tick in range(0, 11, 2):
        out.append(f'<line class="c-grid" x1="{x0}" x2="{x0 + w}" y1="{n(py(tick))}" y2="{n(py(tick))}"/>')
        out.append(label(x0 - 8, py(tick) + 4, str(tick), "c-mut", "end"))
    for tick in range(5, 17):
        out.append(label(px(tick), y0 + h + 18, str(tick), "c-mut", "middle"))
    out.append(f'<line class="c-base" x1="{x0}" x2="{x0 + w}" y1="{y0 + h}" y2="{y0 + h}"/>')
    out.append(label(x0 + w / 2, y0 + h + 40, "Heave period, s", "c-mut", "middle"))
    for depth, cls in (("1500", "l-a"), ("3000", "l-b")):
        row = data["depths"][depth]["hang_off"]
        points = list(zip(row["periods_s"], row["heave_limit_m"]))
        out.append(f'<polyline class="{cls}" points="{" ".join(f"{n(px(a))},{n(py(b))}" for a, b in points)}"/>')
        for a, b in points:
            out.append(f'<g class="pt"><title>{int(depth):,} m, {a:g} s: {b:.2f} m</title><circle class="hit" cx="{n(px(a))}" '
                       f'cy="{n(py(b))}" r="10"/><circle class="{cls}-dot" cx="{n(px(a))}" cy="{n(py(b))}" r="3"/></g>')
        out.append(label(px(16) + 10, py(points[-1][1]) + 4, f"{int(depth):,} m", extra=' font-weight="700"'))
    return "\n".join(out) + "\n</svg></div>\n" + (
        f'<figcaption><p class="fig-title">{title}</p>\n'
        "Riser full of seawater with the lower marine riser package on its end, held rigidly at the rig (hard hang-off), "
        "5 % damping. The axial natural period is "
        f'{data["depths"]["1500"]["hang_off"]["axial_period_s"]:.1f} s in 1,500 m and '
        f'{data["depths"]["3000"]["hang_off"]["axial_period_s"]:.1f} s in 3,000 m. Illustrative; not for use on a rig.</figcaption>'
    )


def icon(name):
    hull, foot, seabed, extra = ICONS[name]
    parts = ['<line class="i-sea" x1="4" x2="68" y1="18" y2="18"/>', '<line class="i-bed" x1="4" x2="68" y1="62" y2="62"/>',
             f'<path class="i-hull" d="M{hull - 13} 13h26l-4 8h-18z"/>', f'<path class="i-line" d="M{hull} 13V4"/>']
    if seabed:
        parts.append('<rect class="i-bop" x="32" y="54" width="8" height="8"/>')
    if foot:
        bend = 12 if extra == "current" else 0
        parts.append(f'<path class="i-riser" d="M{hull} 21Q{(hull + foot[0]) / 2 + bend:g} {(21 + foot[1]) / 2:g} {foot[0]} {foot[1]}"/>')
        if foot[1] < 50:
            size = 8 if extra == "stack" else 5
            parts.append(f'<rect class="i-bop" x="{foot[0] - 4}" y="{foot[1]}" width="8" height="{size}"/>')
    parts.append({
        "go": '<path class="i-arrow" d="M46 10h14M55 6l5 4-5 4"/>',
        "back": '<path class="i-arrow" d="M30 10H16M21 6l-5 4 5 4"/>',
        "hold": '<path class="i-arrow" d="M28 24L10 60M44 24l18 36"/>',
        "pipe": '<path class="i-arrow" d="M36 62v8"/>',
        "wave": '<path class="i-arrow" d="M6 30q5-6 10 0t10 0M46 30q5-6 10 0t10 0"/>',
        "current": '<path class="i-arrow" d="M6 28h18M19 24l5 4-5 4M6 40h11M12 36l5 4-5 4"/>',
        "stack": "",
        "": "",
    }[extra])
    return f'<svg class="op-ic" viewBox="0 0 72 72" aria-hidden="true" focusable="false">{"".join(parts)}</svg>'


def matrix_table():
    rows = list(csv.DictReader((DATA / "orcaflex-analysis-matrix.csv").read_text(encoding="utf-8").splitlines()))
    body, total = [], 0
    for row in rows:
        total += int(row["cases"])
        cells = "".join(f'<td class="t">{html.escape(row[k])}</td>' for k in ("model", "variables"))
        cells += f'<td>{int(row["cases"]):,}</td>'
        cells += "".join(f'<td class="t">{html.escape(row[k])}</td>' for k in ("environment", "criterion"))
        body.append(f'<tr><th scope="row" class="t">{row["id"]}. {html.escape(row["analysis"])}</th>{cells}</tr>')
    return (
        '<div class="tbl-scroll"><table id="table-4"><caption>Table 4. OrcaFlex analysis matrix for the generic riser '
        f"({total:,} cases, none run yet)</caption>\n<thead><tr><th class=\"t\" scope=\"col\">Analysis</th><th class=\"t\" scope=\"col\">Model</th>"
        '<th class="t" scope="col">Variables</th><th scope="col">Cases</th><th class="t" scope="col">Environment</th>'
        '<th class="t" scope="col">Acceptance</th></tr></thead>\n<tbody>\n' + "\n".join(body) + "\n</tbody></table></div>"
    )


def scenario_table(data):
    body = []
    rows = data["depths"]["1500"]["station_loss"]
    for name, a in rows.items():
        b = data["depths"]["3000"]["station_loss"][name]
        heading = {"beam_on": "beam", "bow_on": "bow"}[a["heading"]]
        force = a["environmental_force_mn"] + a["fault_thrust_mn"]
        body.append(
            f'<tr><th scope="row" class="t">{a["label"]}</th><td class="t">{heading}</td><td>{a["wind_m_s"]:g}</td><td>{a["current_m_s"]:g}</td>'
            f'<td>{a["hs_m"]:g}</td><td>{force:.1f}</td>'
            + "".join(f'<td>{d["red_offset_m"]:.0f} ({d["red_offset_m"] / depth * 100:.1f} %)</td><td>{d["disconnect_time_s"]:.0f}</td>'
                      for d, depth in ((a, 1500), (b, 3000))) + "</tr>")
    return (
        '<div class="tbl-scroll"><table id="table-3"><caption>Table 3. Loss-of-position scenarios and results, 60 s disconnect sequence</caption>\n'
        '<thead><tr><th class="t" scope="col">Scenario</th><th class="t" scope="col">Weather on</th><th scope="col">Wind, m/s</th><th scope="col">Current, m/s</th>'
        '<th scope="col">Hs, m</th><th scope="col">Force at start, MN</th><th scope="col">Red circle in 1,500 m, m</th><th scope="col">Time to limit, s</th>'
        '<th scope="col">Red circle in 3,000 m, m</th><th scope="col">Time to limit, s</th></tr></thead>\n<tbody>\n' + "\n".join(body) + "\n</tbody></table></div>"
    )


def embedded(data):
    keep = {
        "grid_currents_m_s": data["grid_currents_m_s"], "grid_offsets_pct": data["grid_offsets_pct"],
        "criteria": data["inputs"]["criteria"], "conductor_yield_moment_mnm": data["conductor_yield_moment_mnm"],
        "depths": {
            depth: {
                "grid": {p: row["envelopes"][p]["grid"] for p, _ in PROFILES},
                "station_loss": {k: {f: v[f] for f in ("disconnect_time_s", "disconnect_offset_m", "track_step_s", "track_offset_m")}
                                 for k, v in row["station_loss"].items()},
            } for depth, row in data["depths"].items()
        },
    }
    return f'<script type="application/json" id="riser-data">{json.dumps(keep, separators=(",", ":"))}</script>'


def fill(page, data):
    blocks = {
        "fig-envelopes": envelope_figure(data), "fig-timeline": timeline_figure(data), "fig-hang-off": hang_off_figure(data),
        "table-scenarios": scenario_table(data), "table-matrix": matrix_table(), "data": embedded(data),
        **{f"icon-{name}": icon(name) for name in ICONS},
    }
    for name, body in blocks.items():
        pattern = re.compile(rf"(<!-- gen:{name} -->).*?(<!-- /gen:{name} -->)", re.S)
        if len(pattern.findall(page)) != 1:
            raise SystemExit(f"block {name} must occur once")
        glue = "" if name.startswith("icon-") else "\n"
        page = pattern.sub(lambda m: f"{m.group(1)}{glue}{body}{glue}{m.group(2)}", page)
    return page


def main():
    data = json.loads((DATA / "generic-gulf-of-mexico.json").read_text(encoding="utf-8"))
    page = PAGE.read_text(encoding="utf-8")
    filled = fill(page, data)
    if "--check" in sys.argv:
        raise SystemExit(0 if filled == page else "article is out of date; run scripts/drilling_riser_series.py")
    PAGE.write_text(filled, encoding="utf-8")


if __name__ == "__main__":
    main()
