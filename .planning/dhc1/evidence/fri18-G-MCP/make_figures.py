"""Draw Figures 3 and 4 of the MCP article as inline SVG from the saved live runs.

Run from the repository root:
    python3 .planning/dhc1/evidence/fri18-G-MCP/make_figures.py
Writes fig3-hs.svg and fig4-decline.svg beside this file. Every plotted value comes
from the saved data or the live tool responses; nothing is recomputed here except
the placement of points on the page.
"""
import json
import pathlib
from datetime import date

HERE = pathlib.Path(__file__).parent
BLUE, ORANGE, INK, MUTED, GRID = "#1d6fb8", "#c2571a", "#1d2733", "#49616d", "#d5dde5"
FONT = 'font-family="Segoe UI,Arial,sans-serif"'


def axis_text(x, y, s, anchor="middle", size=17, fill=MUTED, weight=None):
    w = f' font-weight="{weight}"' if weight else ""
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}"{w}>{s}</text>'


def fig3():
    d = json.loads((HERE / "data-ndbc" / "hs_series.json").read_text())
    hs = d["hs_series_m"]
    W, H, L, R, T, B = 640, 360, 58, 20, 40, 300
    ymax = 4.5
    x = lambda i: L + i * (W - L - R) / (len(hs) - 1)
    y = lambda v: B - v * (B - T) / ymax
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H + 10}" role="img" '
           'aria-labelledby="f3-title" aria-describedby="f3-desc">',
           '<title id="f3-title">Figure 3. Significant wave height at NDBC buoy 42040, '
           '21 March to 27 April 2024, every 3 hours</title>',
           f'<desc id="f3-desc">Line chart of 300 wave heights from {min(hs):.2f} to {max(hs):.2f} m. '
           f'A dashed line marks the 1.5 m lift limit. {sum(v > 1.5 for v in hs)} of the 300 points '
           'lie above it, in several separate spells; the longest calm spell lasts ten days.</desc>',
           f'<rect width="{W}" height="{H + 10}" fill="#ffffff"/>', f'<g {FONT}>']
    for v in range(0, 5):
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y(v):.1f}" y2="{y(v):.1f}" stroke="{GRID}" stroke-width="1"/>')
        out.append(axis_text(L - 8, y(v) + 6, f"{v}", "end"))
    out.append(axis_text(12, 20, "Hs (m)", "start", 16))
    # Day ticks: series starts 2024-03-21 00 UTC, 8 points per day.
    for label, day in [("21 Mar", 0), ("1 Apr", 11), ("11 Apr", 21), ("21 Apr", 31)]:
        xi = x(day * 8)
        out.append(f'<line x1="{xi:.1f}" x2="{xi:.1f}" y1="{B}" y2="{B + 6}" stroke="{MUTED}"/>')
        out.append(axis_text(xi, B + 26, label, "start" if day == 0 else "middle"))
    pts = " ".join(f"{x(i):.1f},{y(v):.1f}" for i, v in enumerate(hs))
    out.append(f'<polyline points="{pts}" fill="none" stroke="{BLUE}" stroke-width="2" stroke-linejoin="round"/>')
    out.append(f'<line x1="{L}" x2="{W - R}" y1="{y(1.5):.1f}" y2="{y(1.5):.1f}" stroke="{ORANGE}" '
               'stroke-width="2" stroke-dasharray="7 5"/>')
    out.append(f'<line x1="{W - R - 230}" x2="{W - R - 196}" y1="{y(4.0) - 6:.1f}" y2="{y(4.0) - 6:.1f}" stroke="{ORANGE}" stroke-width="2" stroke-dasharray="7 5"/>')
    out.append(axis_text(W - R - 4, y(4.0), "1.5 m lift limit", "end", 17, INK, 600))
    imax = hs.index(max(hs))
    out.append(axis_text(x(imax) + 8, y(max(hs)) + 4, f"peak {max(hs):.2f} m", "start", 16, INK))
    out.append(axis_text(L, H + 2, "Source: NOAA NDBC station 42040, 2024 historical file (public domain).", "start", 14))
    out.append("</g></svg>")
    (HERE / "fig3-hs.svg").write_text("\n".join(out) + "\n")


def add_months(first, n):
    y0, m0 = map(int, first.split("-"))
    k = (m0 - 1) + n
    return date(y0 + k // 12, k % 12 + 1, 1)


def fig4():
    m = json.loads((HERE / "data-bsee" / "monthly.json").read_text())
    run = json.loads((HERE / "wf3-field-run.json").read_text())
    exp_ = run["steps"][1]["response"]["result"]
    harm = run["steps"][2]["response"]["result"]
    n_hist = len(m["monthly_oil_rate_bopd"])
    W, H, L, R, T, B = 640, 380, 70, 24, 44, 316
    x0, x1 = date(2024, 1, 1), date(2037, 1, 1)
    span = (x1 - x0).days
    x = lambda dt: L + (dt - x0).days * (W - L - R) / span
    ymax = 10000
    y = lambda v: B - v * (B - T) / ymax
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H + 10}" role="img" '
           'aria-labelledby="f4-title" aria-describedby="f4-desc">',
           '<title id="f4-title">Figure 4. Field EW873 monthly oil rate, May 2024 to September 2026, '
           'with the two decline forecasts</title>',
           '<desc id="f4-desc">Dots show 29 monthly rates falling from about 8,500 to about 6,100 bopd. '
           'Two forecasts run on to 2036. After ten years the exponential forecast, a solid line, is near 1,200 bopd '
           'and the harmonic forecast, a dashed line, near 2,500 bopd. The exponential reaches the 500 bopd limit '
           'about 2042, off the chart.</desc>',
           f'<rect width="{W}" height="{H + 10}" fill="#ffffff"/>', f'<g {FONT}>']
    for v in range(0, 10001, 2000):
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y(v):.1f}" y2="{y(v):.1f}" stroke="{GRID}"/>')
        out.append(axis_text(L - 8, y(v) + 6, f"{v:,}", "end"))
    out.append(axis_text(12, 20, "Oil rate (bopd)", "start", 16))
    for yr in (2024, 2028, 2032, 2036):
        xi = x(date(yr, 1, 1))
        out.append(f'<line x1="{xi:.1f}" x2="{xi:.1f}" y1="{B}" y2="{B + 6}" stroke="{MUTED}"/>')
        out.append(axis_text(xi, B + 26, str(yr)))
    out.append(f'<line x1="{L}" x2="{W - R}" y1="{y(500):.1f}" y2="{y(500):.1f}" stroke="{MUTED}" stroke-dasharray="2 4"/>')
    out.append(axis_text(x(date(2027, 1, 1)), y(500) - 6, "500 bopd economic limit", "start", 15, INK))
    for name, res, colour, dash in (("Exponential", exp_, BLUE, ""), ("Harmonic", harm, ORANGE, ' stroke-dasharray="9 6"')):
        pts = [(add_months(m["first_month"], n_hist - 1), m["monthly_oil_rate_bopd"][-1])]
        pts += [(add_months(m["first_month"], n_hist - 1 + f["forecast_month"]), f["oil_rate_bopd"])
                for f in res["forecast"] if add_months(m["first_month"], n_hist - 1 + f["forecast_month"]) <= x1]
        out.append(f'<polyline points="{" ".join(f"{x(d):.1f},{y(v):.1f}" for d, v in pts)}" fill="none" '
                   f'stroke="{colour}" stroke-width="2.5"{dash}/>')
    out.append(axis_text(x(date(2032, 6, 1)), y(3600), "Harmonic (dashed)", "start", 17, INK, 600))
    out.append(axis_text(x(date(2028, 9, 1)), y(2500), "Exponential (solid)", "start", 17, INK, 600))
    for i, v in enumerate(m["monthly_oil_rate_bopd"]):
        dt = add_months(m["first_month"], i)
        out.append(f'<circle cx="{x(dt):.1f}" cy="{y(v):.1f}" r="4" fill="#3d4b55" stroke="#ffffff" stroke-width="1.5">'
                   f'<title>{m["months"][i]}: {v:,.0f} bopd</title></circle>')
    out.append(axis_text(x(date(2024, 5, 1)), y(9300), "BSEE monthly rates", "start", 17, INK, 600))
    out.append(axis_text(L, H + 2, "Source: BSEE OGOR-A production files; forecasts from the live decline_and_eur tool.", "start", 14))
    out.append("</g></svg>")
    (HERE / "fig4-decline.svg").write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    fig3()
    fig4()
