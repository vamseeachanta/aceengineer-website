"""Build the bottom-up workflow figures and tables for the Offshore wind farms series.

Figures 2 and 3 belong to Part 1E. Figures C1 to C3 and Tables C2 to C6 belong
to Appendix C.

Reads the stored digitalmodel results in
assets/articles/offshore-wind-farms-what-goes-in-cost-and-limits/data/ and
writes one inline SVG snippet per figure into the output directory. The
snippets use the CSS classes already defined in the article.

    uv run python scripts/articles/wind1_bottom_up_figures.py OUT_DIR
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "assets/articles/offshore-wind-farms-what-goes-in-cost-and-limits/data"
FONT = 'font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13"'

# NREL Cost of Wind Energy Review: 2024 Edition, fixed-bottom reference, slide 37 (2023 USD/kW)
NREL_GROUPS = {"turbine": 1770, "foundation": 764 + 25, "electrical": 251 + 227 + 243,
               "installation": 830, "development": 123 + 167, "soft": 1012}
NREL_GROSS_CF, NREL_NET_CF = 58.0, 49.0


def fmt(x: float, nd: int = 0) -> str:
    return f"{x:,.{nd}f}"


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def svg_open(fid: str, h: int, title: str, desc: str) -> list[str]:
    return [f'<div class="fig-scroll"><svg class="chart" viewBox="0 0 760 {h}" role="img" '
            f'aria-labelledby="{fid}-t {fid}-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
            f'<title id="{fid}-t">{esc(title)}</title>', f'<desc id="{fid}-d">{esc(desc)}</desc>',
            f'<rect class="c-bg" width="760" height="{h}"/>']


def arrow_down(x: float, y1: float, y2: float) -> list[str]:
    return [f'<line class="c-flow" x1="{x}" x2="{x}" y1="{y1}" y2="{y2 - 6}"/>',
            f'<path class="c-arrow" d="M{x},{y2} l-5,-8 h10 z"/>']


def arrow_right(x1: float, x2: float, y: float) -> list[str]:
    return [f'<line class="c-flow" x1="{x1}" x2="{x2 - 6}" y1="{y}" y2="{y}"/>',
            f'<path class="c-arrow" d="M{x2},{y} l-8,-5 v10 z"/>']


def fig_layers(r: dict) -> str:
    e, f, c = r["energy"], r["foundation"], r["cost"]
    w50 = next(v["wave"] for k, v in f["load"]["cases"].items() if k.startswith("E-2"))
    wake = e["wakes"][e["main_wake_model"]]["wake_loss_pct"]
    vdays = sum(op["elapsed_days"] for op in r["installation"]["campaign"])
    layers = [
        ("Atmosphere", "atmosphere.py", f"{r['resource']['mean_speed_hub_ms']:.2f} m/s mean at {r['resource']['hub_height_m']:.0f} m hub"),
        ("Resource", "resource.py", f"Weibull k {r['resource']['weibull_hub']['k']:.2f}, A {r['resource']['weibull_hub']['A']:.1f} m/s"),
        ("Turbine", "power_curve.py", f"gross capacity factor {100 * e['gross_cf']:.1f}%"),
        ("Wake", "wake.py", f"wake loss {wake:.1f}% (Gaussian model)"),
        ("Waves", "waves.py", f"{w50['wave_height_m']:.1f} m wave: {w50['mudline_moment_knm'] / 1000:.0f} MN m at seabed"),
        ("Foundation", "monopile.py", f"{f['diameter_m']:.1f} m pile, {f['wall_mm']:.0f} mm wall, {fmt(f['mass_t'])} t"),
        ("Installation", "installation.py", f"{fmt(vdays)} vessel days with weather"),
        ("Cost", "costing.py", f"{fmt(c['total_usd_per_kw'])} USD/kW, {r['lcoe']['fcr_usd_per_mwh']:.0f} USD/MWh"),
    ]
    data = [("NDBC buoy 44008, 2023", "8,760 hourly wind and wave records"),
            ("IEA 15 MW turbine", "power and thrust table"),
            ("Unit rates", "ORBIT model, NREL 2024 review")]
    results = [("Net energy", f"{e['net_mwh'] / 1e6:.2f} TWh a year, CF {100 * e['net_cf']:.1f}%"),
               ("Monopile steel", f"{fmt(f['mass_t'] * r['farm']['turbines'] / 1000, 1)} thousand t"),
               ("Capital cost", f"{fmt(c['total_usd_per_kw'])} USD per kW"),
               ("Levelised cost", f"{r['lcoe']['fcr_usd_per_mwh']:.0f} USD per MWh")]
    h = 600
    desc = ("Flow diagram. Three data inputs (" + "; ".join(f"{a}: {b}" for a, b in data)
            + ") feed eight shared physics layers run in order: "
            + "; ".join(f"{i + 1}. {n} ({m}): {v}" for i, (n, m, v) in enumerate(layers))
            + ". The layers produce four results: " + "; ".join(f"{a}: {b}" for a, b in results) + ".")
    out = svg_open("f7", h, "Figure C1. The bottom-up workflow: data, shared physics layers and results", desc)
    out += ['<text class="c-ink" x="20" y="30" font-weight="600">Data in</text>',
            '<text class="c-ink" x="262" y="30" font-weight="600">Shared physics layers (digitalmodel)</text>',
            '<text class="c-ink" x="562" y="30" font-weight="600">Results</text>']
    top, bh, gap = 44, 56, 11
    for i, (name, mod, val) in enumerate(layers):
        y = top + i * (bh + gap)
        out += [f'<rect class="b-in" x="262" y="{y}" width="268" height="{bh}" rx="4"/>',
                f'<text class="c-ink" x="274" y="{y + 22}" font-weight="600">{i + 1}. {esc(name)}</text>',
                f'<text class="c-mut" x="518" y="{y + 22}" text-anchor="end" font-size="12">{mod}</text>',
                f'<text class="c-ink" x="274" y="{y + 43}" font-size="12.5">{esc(val)}</text>']
        if i:
            out += arrow_down(396, y - gap, y)
    for i, (a, b) in enumerate(data):
        y = 70 + i * 140
        out += [f'<rect class="b-in" x="16" y="{y}" width="212" height="64" rx="4"/>',
                f'<text class="c-ink" x="28" y="{y + 26}" font-weight="600">{esc(a)}</text>',
                f'<text class="c-ink" x="28" y="{y + 47}" font-size="12">{esc(b)}</text>']
        out += arrow_right(228, 262, y + 32)
    for i, (a, b) in enumerate(results):
        y = 90 + i * 120
        out += [f'<rect class="b-out" x="562" y="{y}" width="182" height="64" rx="4"/>',
                f'<text class="c-ink" x="574" y="{y + 26}" font-weight="600">{esc(a)}</text>',
                f'<text class="c-ink" x="574" y="{y + 47}" font-size="12">{esc(b)}</text>']
        out += arrow_right(530, 562, y + 32)
    out.append("</svg></div>")
    return "\n".join(out)


def hbar_rows(rows, x0, x1, vmax, y0, rh, ticks, tick_fmt):
    """rows: (label, value, cls, value_text, tooltip, band)."""
    out = []
    scale = (x1 - x0) / vmax
    ybot = y0 + rh * len(rows)
    for t in ticks:
        x = x0 + t * scale
        out += [f'<line class="c-grid" x1="{x:.1f}" x2="{x:.1f}" y1="{y0 - 6}" y2="{ybot}"/>',
                f'<text class="c-mut" x="{x:.1f}" y="{ybot + 18}" text-anchor="middle">{tick_fmt(t)}</text>']
    for i, (label, v, cls, vt, tip, band) in enumerate(rows):
        y = y0 + i * rh
        if band:
            out.append(f'<rect class="c-band" x="0" y="{y}" width="760" height="{rh}"/>')
        out += [f'<g class="pt"><title>{esc(tip)}</title>',
                f'<rect class="hit" x="0" y="{y}" width="760" height="{rh}"/>',
                f'<text class="c-ink" x="{x0 - 10}" y="{y + rh / 2 + 5}" text-anchor="end">{esc(label)}</text>',
                f'<rect class="{cls}" x="{x0}" y="{y + 6}" width="{v * scale:.1f}" height="{rh - 12}" rx="2"/>',
                f'<text class="c-ink" x="{x0 + v * scale + 6:.1f}" y="{y + rh / 2 + 5}">{esc(vt)}</text></g>']
    return out


def fig_energy(r: dict) -> str:
    e = r["energy"]
    wake = e["wakes"][e["main_wake_model"]]["wake_loss_pct"]
    g = 100 * e["gross_cf"]
    aw = g * (1 - wake / 100)
    n = 100 * e["net_cf"]
    rows = [("Workflow: gross, free stream", g, "g-tur", f"{g:.1f}%", f"Workflow gross capacity factor {g:.1f}%", True),
            ("Workflow: after wakes", aw, "g-tur", f"{aw:.1f}% (wake loss {wake:.1f}%)", f"After wakes {aw:.1f}%", True),
            ("Workflow: net", n, "g-tur", f"{n:.1f}% (other losses {e['other_loss_pct']:.1f}%)", f"Net {n:.1f}%", True),
            ("NREL reference: gross", NREL_GROSS_CF, "g-bos", f"{NREL_GROSS_CF:.1f}%", "NREL gross 58.0%", False),
            ("NREL reference: net", NREL_NET_CF, "g-bos", f"{NREL_NET_CF:.1f}% (all losses 15.5%)", "NREL net 49.0%", False)]
    desc = ("Horizontal bar chart of capacity factor in percent. " + "; ".join(f"{a}: {c}" for a, _, _, c, _, _ in rows)
            + ". The workflow uses the IEA 15 MW turbine and buoy 44008 wind; NREL uses a 12 MW turbine at its own reference site.")
    out = svg_open("f8", 300, "Figure C2. Capacity factor from gross to net: workflow against the NREL reference", desc)
    out += ['<rect class="g-tur" x="20" y="14" width="12" height="12" rx="2"/><text class="c-ink" x="38" y="25">Workflow, IEA 15 MW, buoy 44008 wind</text>',
            '<rect class="g-bos" x="360" y="14" width="12" height="12" rx="2"/><text class="c-ink" x="378" y="25">NREL 2024 fixed-bottom reference, 12 MW</text>']
    out += hbar_rows(rows, 250, 620, 60, 50, 40, [0, 10, 20, 30, 40, 50, 60], lambda t: f"{t}%")
    out += ['<text class="c-ink" x="435" y="290" text-anchor="middle">Capacity factor, percent of rated output over a year</text>', "</svg></div>"]
    return "\n".join(out)


MARKS = {"circle": lambda x, y, c: f'<circle class="{c}" cx="{x:.1f}" cy="{y:.1f}" r="5"/>',
         "square": lambda x, y, c: f'<rect class="{c}" x="{x - 4.5:.1f}" y="{y - 4.5:.1f}" width="9" height="9"/>',
         "triangle": lambda x, y, c: f'<path class="{c}" d="M{x:.1f},{y - 6:.1f} l6,10 h-12 z"/>',
         "diamond": lambda x, y, c: f'<path class="{c}" d="M{x:.1f},{y - 6:.1f} l6,6 l-6,6 l-6,-6 z"/>'}


def fig_horns_rev(b: dict) -> str:
    series = [("Measured, UpWind WP8", b["measured"], "m-ink", "l-ink", "circle", ""),
              (f"Gaussian, 5° spread fitted (RMS {b['gaussian_sigma5']['rms']:.3f})", b["gaussian_sigma5"]["row"], "m-us", "l-us", "square", ""),
              (f"Jensen, 5° spread fitted (RMS {b['jensen_sigma5']['rms']:.3f})", b["jensen_sigma5"]["row"], "m-au", "l-au", "triangle", ""),
              (f"Gaussian, ±2.5° bin only (RMS {b['gaussian_sigma0']['rms']:.3f})", b["gaussian_sigma0"]["row"], "m-ot", "l-ot", "diamond", ' stroke-dasharray="6 4"')]
    x0, x1, y0, y1, vmin, vmax = 90, 730, 70, 350, 0.3, 1.05
    X = lambda i: x0 + (x1 - x0) * i / 9  # noqa: E731
    Y = lambda v: y1 - (y1 - y0) * (v - vmin) / (vmax - vmin)  # noqa: E731
    desc = ("Power at positions 1 to 10, wind from 270 degrees at 8 m/s. "
            "Measured power is normalised by reference turbine WT07 and averaged over rows 2 to 7 (UpWind WP8, Table 11). "
            + " ".join(f"{name}: " + ", ".join(f"{v:.3f}" for v in vals) + "." for name, vals, *_ in series))
    out = svg_open("f9", 410, "Figure 2. Horns Rev 1 row efficiency: measured against the two wake models", desc)
    for i, (name, vals, mc, lc, shape, dash) in enumerate(series):
        lx, ly = 20 + (i % 2) * 370, 22 + (i // 2) * 24
        out += [f'<line class="{lc} c-grow" x1="{lx}" x2="{lx + 30}" y1="{ly}" y2="{ly}"{dash}/>' if dash else
                f'<line class="{lc}" stroke-width="2" x1="{lx}" x2="{lx + 30}" y1="{ly}" y2="{ly}"/>',
                MARKS[shape](lx + 15, ly, mc), f'<text class="c-ink" x="{lx + 38}" y="{ly + 5}">{esc(name)}</text>']
    for v in [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]:
        out += [f'<line class="c-grid" x1="{x0}" x2="{x1}" y1="{Y(v):.1f}" y2="{Y(v):.1f}"/>',
                f'<text class="c-mut" x="{x0 - 8}" y="{Y(v) + 4:.1f}" text-anchor="end">{v:.1f}</text>']
    for i in range(10):
        out.append(f'<text class="c-mut" x="{X(i):.1f}" y="{y1 + 20}" text-anchor="middle">{i + 1}</text>')
    for name, vals, mc, lc, shape, dash in reversed(series):  # measured drawn last, on top
        pts = " ".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in enumerate(vals))
        out.append(f'<polyline class="{lc}" fill="none" stroke-width="2" points="{pts}"{dash}/>')
        for i, v in enumerate(vals):
            out += [f'<g class="pt"><title>{esc(name)}, turbine {i + 1}: {v:.3f}</title>', MARKS[shape](X(i), Y(v), mc), "</g>"]
    out += [f'<text class="c-ink" x="{(x0 + x1) / 2}" y="{y1 + 44}" text-anchor="middle">Turbine position in the row, upwind first (7 rotor diameters apart)</text>',
            f'<text class="c-ink" x="24" y="{(y0 + y1) / 2}" text-anchor="middle" transform="rotate(-90 24 {(y0 + y1) / 2})">Normalised power</text>',
            "</svg></div>"]
    return "\n".join(out)


def fig_layout(r: dict) -> str:
    e = r["energy"]
    eff = e["wakes"][e["main_wake_model"]]["turbine_efficiency"]
    xs, ys = r["farm"]["layout_x_m"], r["farm"]["layout_y_m"]
    sx, sy = r["farm"]["spacing_m"]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    X = lambda x: 90 + (x - minx) / (maxx - minx) * 560  # noqa: E731
    Y = lambda y: 360 - (y - miny) / (maxy - miny) * 250  # noqa: E731
    lo, hi = min(eff), max(eff)
    sec = r["resource"]["sector_frequency_pct"]
    k = max(range(len(sec)), key=lambda i: sec[i])
    top_lo, top_hi, top_pct = (30 * k - 15) % 360, 30 * k + 15, sec[k]
    order = sorted(range(len(eff)), key=lambda i: eff[i])
    desc = (f"Plan of {len(eff)} turbines in 5 rows of 8, {sx:,.0f} m apart (7 rotor diameters), north up. Each circle shows the "
            f"turbine's annual output as a percentage of an unwaked turbine, from {100 * lo:.1f}% to {100 * hi:.1f}%. "
            f"The lowest five: " + ", ".join(f"row {int((ys[i] - miny) / sy) + 1} from south, column {int((xs[i] - minx) / sx) + 1} from west, {100 * eff[i]:.1f}%" for i in order[:5])
            + f". The most frequent wind comes from {top_lo} to {top_hi} degrees ({top_pct:.1f}% of hours).")
    out = svg_open("f10", 430, "Figure C3. Annual output of each turbine as a share of an unwaked turbine, Gaussian wake model", desc)
    out += ['<text class="c-mut" x="20" y="26">Circle number: percent of unwaked output. Darker ring: larger loss.</text>',
            '<text class="c-ink" x="712" y="60" text-anchor="middle" font-weight="600">N</text>',
            '<path class="c-arrow" d="M712,66 l-6,14 h12 z"/>', '<line class="c-flow" x1="712" x2="712" y1="80" y2="104"/>']
    for i, (x, y) in enumerate(zip(xs, ys)):
        loss = (hi - eff[i]) / (hi - lo) if hi > lo else 0
        out += [f'<g class="pt"><title>Turbine at x {x:,.0f} m, y {y:,.0f} m: {100 * eff[i]:.1f}% of unwaked output</title>',
                f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="27" class="c-bg" stroke="var(--teal)" stroke-width="{1.5 + 6 * loss:.1f}"/>',
                f'<text class="c-ink" x="{X(x):.1f}" y="{Y(y) + 5:.1f}" text-anchor="middle" font-size="13.5">{100 * eff[i]:.1f}</text></g>']
    yb = 404
    out += [f'<line class="c-base" x1="{X(minx):.1f}" x2="{X(minx + sx):.1f}" y1="{yb}" y2="{yb}"/>',
            f'<text class="c-ink" x="{X(minx) + (X(minx + sx) - X(minx)) / 2:.1f}" y="{yb + 18}" text-anchor="middle">{sx:,.0f} m (7 D)</text>',
            f'<text class="c-mut" x="740" y="{yb + 18}" text-anchor="end">Most frequent wind: from {top_lo}° to {top_hi}°, {top_pct:.1f}% of hours</text>',
            "</svg></div>"]
    return "\n".join(out)


def fig_capex(r: dict) -> str:
    g = r["cost"]["groups_usd_per_kw"]
    names = [("turbine", "Turbine (allowance)"), ("foundation", "Foundation (steel bottom-up)"),
             ("electrical", "Cables (bottom-up), substation"), ("installation", "Installation (vessel days)"),
             ("development", "Development and lease"), ("soft", "Contingency, finance, other")]
    rows = []
    for i, (k, label) in enumerate(names):
        band = i % 2 == 0
        rows.append((label + ": workflow", g[k], "g-tur", fmt(g[k]), f"{label}, workflow: {fmt(g[k])} USD/kW", band))
        rows.append(("NREL", NREL_GROUPS[k], "g-bos", fmt(NREL_GROUPS[k]), f"{label}, NREL reference: {fmt(NREL_GROUPS[k])} USD/kW", band))
    tot = r["cost"]["total_usd_per_kw"]
    desc = ("Paired horizontal bars in 2023 USD per kW, workflow then NREL reference: "
            + "; ".join(f"{label} {fmt(g[k])} and {fmt(NREL_GROUPS[k])}" for k, label in names)
            + f". Totals {fmt(tot)} and 5,411.")
    out = svg_open("f11", 600, "Figure 3. Capital cost by group: bottom-up workflow against the NREL reference, 2023 USD per kW", desc)
    out += ['<rect class="g-tur" x="20" y="14" width="12" height="12" rx="2"/><text class="c-ink" x="38" y="25">Workflow, total ' + fmt(tot) + ' USD/kW</text>',
            '<rect class="g-bos" x="360" y="14" width="12" height="12" rx="2"/><text class="c-ink" x="378" y="25">NREL reference, total 5,411 USD/kW</text>']
    out += hbar_rows(rows, 280, 660, 2000, 48, 40, [0, 500, 1000, 1500, 2000], lambda t: fmt(t))
    out += ['<text class="c-ink" x="470" y="584" text-anchor="middle">USD per kW of installed capacity (2023 money)</text>', "</svg></div>"]
    return "\n".join(out)


def main(out_dir: str) -> None:
    r = json.loads((DATA / "bottom-up-workflow-results.json").read_text())
    b = json.loads((DATA / "horns-rev-1-benchmark.json").read_text())
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, text in {"figure-c1": fig_layers(r), "figure-c2": fig_energy(r), "figure-2": fig_horns_rev(b),
                       "figure-c3": fig_layout(r), "figure-3": fig_capex(r)}.items():
        (out / f"{name}.svg.html").write_text(text + "\n")


if __name__ == "__main__":
    main(sys.argv[1])


# --- tables -----------------------------------------------------------------

def _table(tid: str, caption: str, head: list[str], rows: list[list[str]], note: str, left_cols: int = 1) -> str:
    th = "".join(f'<th scope="col"{" class=\"t\"" if i < left_cols else ""}>{esc(h)}</th>' for i, h in enumerate(head))
    body = []
    for row in rows:
        cells = "".join(f'<td{" class=\"t\"" if i < left_cols else ""}>{c}</td>' for i, c in enumerate(row))
        body.append(f"<tr>{cells}</tr>")
    return (f'<div class="tbl-scroll">\n<table id="{tid}">\n<caption>{esc(caption)}</caption>\n'
            f"<thead><tr>{th}</tr></thead>\n<tbody>\n" + "\n".join(body) + "\n</tbody>\n</table>\n"
            f'<p class="tnote">{note}</p>\n</div>')


def table_sectors(r: dict) -> str:
    e = r["energy"]
    freq = r["resource"]["sector_frequency_pct"]
    g = e["wakes"]["gaussian"]["wake_loss_by_sector_pct"]
    j = e["wakes"]["jensen"]["wake_loss_by_sector_pct"]
    rows = [[f"{(30 * i - 15) % 360} to {30 * i + 15}", f"{freq[i]:.1f}", f"{g[i]:.1f}", f"{j[i]:.1f}"] for i in range(12)]
    rows.append(["<strong>All directions</strong>", "100.0", f"<strong>{e['wakes']['gaussian']['wake_loss_pct']:.1f}</strong>",
                 f"<strong>{e['wakes']['jensen']['wake_loss_pct']:.1f}</strong>"])
    return _table("table-c2", "Table C2. Wake loss by wind direction for the 600 MW farm, 2023 buoy record",
                  ["Wind from (degrees)", "Share of hours (%)", "Gaussian wake loss (%)", "Jensen wake loss (%)"], rows,
                  "Losses are energy weighted within each sector. They are largest when the wind blows along the grid lines "
                  "from the east, south or west. Wind along the grid from the north loses less, likely because northerly winds "
                  "were often above rated speed, where a waked turbine still makes full power. Computed by "
                  "<code>digitalmodel.wind_energy</code> from the hourly record.")


def table_monopile(r: dict) -> str:
    f = r["foundation"]
    gov = f["load"]["governing_case"].split(" ")[0]
    rows = [["Water depth (m)", f"{r['site']['water_depth_m']:.0f}", "30", "not stated in the source"],
            ["Outer diameter (m)", f"{f['diameter_m']:.1f}", "10.0", "8.0 to 9.6"],
            ["Wall thickness (mm)", f"{f['wall_mm']:.0f}", "41 to 55", "80 to 114"],
            ["Pile length (m)", f"{f['pile_length_m']:.0f}", "90", "84.7"],
            ["Steel mass per pile (t)", fmt(f["mass_t"]), "1,318", "about 1,590 (average, derived)"],
            ["First natural frequency (Hz)", f"{f['f1_hz']:.3f}", "0.17", "not published"],
            ["What sets the pile", f"{f['governs']}, load case {gov}", "frequency limit (WISDEM sizing)", "not published"]]
    return _table("table-c3", "Table C3. Screening monopile from the workflow against a reference design and a built project",
                  ["Item", "Workflow screen, IEA 15 MW, 34 m", "IEA 15 MW reference design", "Vineyard Wind 1, 13 MW, as built"], rows,
                  "IEA values from NREL/TP-5000-75698 <a href=\"sources-limits-and-series-map.html#ref-62\">[62]</a>. Vineyard Wind 1 values from the fabricator's "
                  "reference list: diameter, wall and length ranges, and 98,320 t for the order, divided here by 62 turbines "
                  "<a href=\"sources-limits-and-series-map.html#ref-70\">[70]</a>. The screen uses a constant wall and an embedment of 4.5 diameters; real piles taper the wall.")


def table_installation(r: dict) -> str:
    names = {"heavy_lift_vessel": "Heavy lift vessel", "wind_turbine_installation_vessel": "Turbine installation vessel",
             "cable_lay_vessel": "Cable lay vessel"}
    rows = []
    for op in r["installation"]["campaign"]:
        # Engine results from 19 Dec 2026 on report this share as calm_hours_pct; older results hold it as workability_pct.
        within_limit = op.get("calm_hours_pct", op["workability_pct"])
        lim = f"Hs {op['hs_limit_m']:.1f} m" + (f", wind {op['wind_limit_ms']:.0f} m/s" if op["wind_limit_ms"] else "")
        rows.append([esc(op["operation"]), names[op["vessel"]], f"{op['start_day']:.0f}", f"{op['units']}", lim, f"{within_limit:.0f}",
                     fmt(op["working_hours"]), fmt(op["port_transit_hours"]), fmt(op["waiting_hours"]), f"{int(op['elapsed_days'] + 0.5)}"])
    return _table("table-c4", "Table C4. Installation campaign simulated hour by hour on the 2023 sea states, starting 1 April",
                  ["Operation", "Vessel", "Starts (day)", "Units", "Weather limit", "Hours within the weather limit (%)", "Working hours", "Port and transit hours",
                   "Waiting on weather (hours)", "Elapsed days"], rows,
                  "Step times, vessel limits and transit speeds are the defaults of NREL's open-source ORBIT model "
                  "<a href=\"sources-limits-and-series-map.html#ref-63\">[63]</a>; the 100 km port distance is assumed. Each step needs its own unbroken weather window. "
                  "Turbines and array cables follow the foundations, without overlap; export cables follow the array cables on the same vessel. "
                  "Day 0 is 1 April 2023; after 31 December the simulation reuses the 2023 records from January. "
                  "Vessel cost adds 7 mobilisation days per vessel (assumed). "
                  "Hours within the limit count every hour at or below the weather limit, including spells shorter than the step.", left_cols=2)


def table_cost(r: dict) -> str:
    rows = []
    for line in r["cost"]["lines"]:
        rows.append([esc(line["line"]), fmt(line["usd_per_kw"]), esc(line["basis"])])
    rows.append(["<strong>Total</strong>", f"<strong>{fmt(r['cost']['total_usd_per_kw'])}</strong>",
                 f"{100 * r['cost']['bottom_up_share']:.0f}% bottom-up"])
    return _table("table-c5", "Table C5. Capital cost lines from the workflow, 2023 USD per kW",
                  ["Line", "USD per kW", "Basis"], rows,
                  "Bottom-up lines are a quantity from the physics layers times an ORBIT unit rate, converted from 2024 to 2023 "
                  "dollars with the US consumer price index (304.702 / 313.689) <a href=\"sources-limits-and-series-map.html#ref-63\">[63]</a>, <a href=\"sources-limits-and-series-map.html#ref-71\">[71]</a>. "
                  "Allowances and the soft cost fractions come from the NREL reference farm <a href=\"sources-limits-and-series-map.html#ref-1\">[1]</a>.")


def table_sensitivity(s: list[dict]) -> str:
    rows = [[esc(x["case"]), f"{x['hub_mean_ms']:.2f}", f"{x['wake_loss_pct']:.1f}", f"{100 * x['net_cf']:.1f}",
             fmt(x["capex_usd_per_kw"]), f"{x['lcoe_usd_per_mwh']:.0f}"] for x in s]
    return _table("table-c6", "Table C6. One change at a time: what moves the answer",
                  ["Case", "Hub mean wind (m/s)", "Wake loss (%)", "Net capacity factor (%)", "Capital cost (USD/kW)",
                   "LCOE (USD/MWh)"], rows,
                  "Each row changes one input of the base case and reruns the whole chain "
                  "(<code>python -m digitalmodel.wind_energy --sensitivities</code>).")


def write_tables(out: Path) -> None:
    r = json.loads((DATA / "bottom-up-workflow-results.json").read_text())
    s = json.loads((DATA / "bottom-up-workflow-sensitivities.json").read_text())
    for name, text in {"table-c2": table_sectors(r), "table-c3": table_monopile(r), "table-c4": table_installation(r),
                       "table-c5": table_cost(r), "table-c6": table_sensitivity(s)}.items():
        (out / f"{name}.html").write_text(text + "\n")


if __name__ == "__main__" and len(sys.argv) > 1:
    write_tables(Path(sys.argv[1]))
