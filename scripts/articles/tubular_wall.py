"""Regenerate the riser wall article from digitalmodel (Python 3.12, digitalmodel on PYTHONPATH).

One worked case runs through the article: a single-casing top-tensioned production riser.
The script calls the digitalmodel functions that the live Deckhand tools port:

* ttr_static_screen     -> digitalmodel.subsea.riser.ttr_screening.screen_ttr
* pipe_burst            -> digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_internal_pressure_check
* pipe_collapse         -> digitalmodel.subsea.pipeline.pipeline_pressure.api_external_collapse_check
* pipe_combined_loading -> digitalmodel.subsea.pipeline.pipeline_pressure.api_combined_loading_internal_check

It also runs the API STD 2RD and DNV F201 wall strategies of digitalmodel on the same case as a
cross-check (no live tool covers them). It writes the generated blocks of the article and the
engine record tests/js/fixtures/articles/riser-wall/engine.json. With --check it fails when either
is stale and writes nothing.
"""

import argparse
import json
import math
from dataclasses import dataclass, replace
from pathlib import Path

from digitalmodel.common.validate import non_negative, positive, real
from digitalmodel.structural.analysis.wall_thickness import (
    DesignFactors, DesignLoads, PipeGeometry, PipeMaterial as WallMaterial,
)
from digitalmodel.structural.analysis.wall_thickness_codes import ApiStd2rdStrategy, DnvStF201Strategy
from digitalmodel.subsea.pipeline.pipeline_pressure import (
    PipeMaterial, api_combined_loading_internal_check, api_external_collapse_check,
)
from digitalmodel.subsea.pipeline.pipeline_pressure_workflow import api_internal_pressure_check
from digitalmodel.subsea.riser.ttr_screening import screen_ttr

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "content/blog/riser-wall-thickness-pressure-and-tension.html"
RECORD = ROOT / "tests/js/fixtures/articles/riser-wall/engine.json"

INCH = 25.4  # mm per inch, exact
# Candidate nominal walls of the 10-3/4 in casing, in inches: the user's list.
CANDIDATES_IN = (0.450, 0.495, 0.545, 0.595, 0.650, 0.700, 0.750, 0.797)
G_TOOL = 9.81  # m/s2, as used by api_water_pressure (pipe_collapse); screen_ttr uses 9.80665


@dataclass(frozen=True)
class Case:
    od_m: float = 0.27305          # 10-3/4 in casing
    length_m: float = 1400.0       # wellhead to tension ring, taken as the water depth
    depth_m: float = 1400.0        # water depth at the wellhead
    smys: float = 448.16           # MPa (65 ksi)
    smts: float = 530.9            # MPa (77 ksi)
    e_mpa: float = 207000.0
    nu: float = 0.3
    allowance_mm: float = 1.0      # corrosion and wear allowance taken off for the pressure checks
    design_mpa: float = 34.5       # design pressure at the top of the riser, outside at zero
    f_d: float = 0.75              # burst design factor supplied for a riser
    steel: float = 7850.0          # kg/m3
    oil: float = 800.0             # kg/m3, contents of casing and tubing
    sea: float = 1025.0            # kg/m3
    tubing: tuple = ((0.1143, 0.00688),)  # 4-1/2 in tubing, OD and wall in m
    offset_m: float = 35.0
    current_n_m: float = 50.0
    tf: float = 1.4
    tf_min: float = 1.3
    stroke_cap_m: float = 7.5


BASE = Case()


def walls(case, nominal_in):
    nominal = nominal_in * INCH / 1000
    return nominal, nominal - case.allowance_mm / 1000


def ttr(case, nominal):
    return screen_ttr(
        length_m=case.length_m, outer_diameter_m=case.od_m, wall_thickness_m=nominal,
        inner_strings=list(case.tubing), steel_density_kg_m3=case.steel,
        youngs_modulus_pa=case.e_mpa * 1e6, contents_density_kg_m3=case.oil,
        seawater_density_kg_m3=case.sea, top_offset_m=case.offset_m,
        current_load_n_per_m=case.current_n_m, minimum_tension_factor=case.tf_min,
        stroke_capacity_m=case.stroke_cap_m, tension_factor=case.tf)


def rp1111(case, nominal_in):
    """The four tool calls of the worked case for one candidate wall, at the top of the riser."""
    nominal, t = walls(case, nominal_in)
    mat = PipeMaterial("user", case.smys, case.smts)
    screen = ttr(case, nominal)
    burst = api_internal_pressure_check(case.design_mpa, 0.0, case.od_m, t, mat,
                                        df_burst=case.f_d, pressure_basis="design")
    collapse = api_external_collapse_check(case.depth_m, case.od_m, t, case.smys)
    combined = api_combined_loading_internal_check(case.design_mpa, 0.0, screen.top_tension_n, 0.0,
                                                   case.od_m, t, mat)
    return {
        "nominal_in": nominal_in, "nominal_mm": nominal * 1000, "checked_mm": t * 1000,
        "d_over_t": case.od_m / t,
        "submerged_weight_n_per_m": screen.submerged_weight_n_per_m,
        "top_tension_kn": screen.top_tension_n / 1000, "base_tension_kn": screen.base_tension_n / 1000,
        "geometric_stroke_m": screen.geometric_stroke_m,
        "angle_lower_deg": math.degrees(screen.response.angle_lower_rad),
        "burst_pressure_mpa": burst["p_b"], "burst_allowable_mpa": burst["p_allowable"],
        "burst": burst["utilization"],
        "collapse_pressure_mpa": collapse["p_c"], "water_pressure_mpa": collapse["p_water"],
        "collapse": collapse["utilization"],
        "yield_tension_kn": combined["T_y"] / 1000, "combined": combined["utilization"],
        "largest_design_mpa": burst["p_allowable"],
    }


def passes(row):
    return all(row[k] <= 1 for k in ("burst", "collapse", "combined"))


def first_pass(rows):
    return next(r for r in rows if passes(r))


def along(case, nominal_in, points=29):
    """Checks along the riser for one wall: depth below the surface from 0 to the wellhead."""
    nominal, t = walls(case, nominal_in)
    mat = PipeMaterial("user", case.smys, case.smts)
    screen = ttr(case, nominal)
    out = []
    for i in range(points):
        depth = case.length_m * i / (points - 1)
        z = case.length_m - depth  # height above the wellhead
        tension = screen.base_tension_n + screen.submerged_weight_n_per_m * z
        p_i = case.design_mpa + case.oil * G_TOOL * depth / 1e6
        p_e = case.sea * G_TOOL * depth / 1e6
        burst = api_internal_pressure_check(p_i, p_e, case.od_m, t, mat, df_burst=case.f_d,
                                            pressure_basis="design")
        combined = api_combined_loading_internal_check(p_i, p_e, tension, 0.0, case.od_m, t, mat)
        collapse = api_external_collapse_check(depth, case.od_m, t, case.smys)
        out.append({"depth_m": depth, "tension_kn": tension / 1000, "net_mpa": p_i - p_e,
                    "burst": burst["utilization"], "combined": combined["utilization"],
                    "collapse_empty": collapse["utilization"]})
    return out


def riser_methods(case, nominal_in):
    """API STD 2RD and DNV F201 strategies of digitalmodel on the same section and loads."""
    nominal, t = walls(case, nominal_in)
    pipe = PipeGeometry(case.od_m, t, fabrication_tolerance=0)
    steel = WallMaterial("user", case.smys * 1e6, case.smts * 1e6)
    top_tension = ttr(case, nominal).top_tension_n
    water = case.sea * G_TOOL * case.depth_m

    def run(strategy, internal=0.0, external=0.0, tension=0.0):
        loads = DesignLoads(internal, external, effective_tension=tension)
        return strategy.run_checks(pipe, steel, loads, DesignFactors())

    def finite(value):
        # API STD 2RD Method 1 has no capacity left when pressure alone uses it up: record None.
        return value if math.isfinite(value) else None

    api, dnv = ApiStd2rdStrategy(), DnvStF201Strategy()
    api_op = run(api, case.design_mpa * 1e6, 0.0, top_tension)
    api_dr = run(api, 0.0, water)
    dnv_op = run(dnv, case.design_mpa * 1e6, 0.0, top_tension)
    dnv_dr = run(dnv, 0.0, water)
    return {
        "api_2rd": {"burst": api_op["burst"][0], "collapse": api_dr["collapse"][0],
                    "combined": finite(api_op["combined"][0])},
        "dnv_f201": {"burst": dnv_op["pressure_containment"][0], "collapse": dnv_dr["combined"][0],
                     "combined": finite(dnv_op["combined"][0])},
    }


def results(case=BASE):
    rows = [rp1111(case, w) for w in CANDIDATES_IN]
    chosen = first_pass(rows)
    index = rows.index(chosen)
    methods = {w: riser_methods(case, w) for w in CANDIDATES_IN}
    firsts = {}
    for name in ("api_2rd", "dnv_f201"):
        firsts[name] = next(w for w in CANDIDATES_IN
                            if all(v is not None and v <= 1 for v in methods[w][name].values()))
    # Mill under-tolerance of 10 % on top of the allowance: first passing candidate.
    def with_tolerance(w):
        t_mm = w * INCH * 0.90 - case.allowance_mm
        return rp1111(replace(case, allowance_mm=w * INCH - t_mm), w)
    tol_first = first_pass([with_tolerance(w) for w in CANDIDATES_IN])["nominal_in"]
    return {
        "case": {k: (list(map(list, v)) if k == "tubing" else v) for k, v in case.__dict__.items()},
        "rows": rows,
        "first_pass_in": chosen["nominal_in"],
        "next_in": rows[index + 1]["nominal_in"],
        "below_in": rows[index - 1]["nominal_in"],
        "along_next": along(case, rows[index + 1]["nominal_in"]),
        "methods": {str(w): m for w, m in methods.items()},
        "method_first_pass_in": firsts,
        "first_pass_with_10pct_tolerance_in": tol_first,
    }


# ---------------------------------------------------------------- page blocks

def f3(x):
    return "none left" if x is None else f"{x:.3f}"


def table_candidates(res):
    """Render nonempty results rows with positive walls and nonnegative loads and indices.

    Use real scalars, including NumPy scalars. A negative or nonfinite index fails
    its check. Reject missing fields, nonnumeric inputs and invalid dimensions or loads.
    """
    if not isinstance(res["rows"], list) or not res["rows"]:
        raise ValueError("rows must be a nonempty list")
    picks = (positive("first_pass_in", res["first_pass_in"]), positive("next_in", res["next_in"]))
    checks = {"burst": "burst", "collapse": "collapse", "combined": "pressure + tension"}
    head = ('<table id="table-5">\n<caption>Table 5. Candidate walls through the three pressure checks of the worked case '
            "(engine run; the live tools give the same values)</caption>\n<thead><tr>"
            "<th>Nominal wall (in)</th><th>Nominal (mm)</th><th>Checked wall (mm)</th><th>Top tension (kN)</th>"
            "<th>Burst</th><th>Collapse, empty</th><th>Pressure + tension</th><th>Largest design pressure (MPa)</th>"
            "<th class=\"t\">Result</th></tr></thead>\n<tbody>")
    body = []
    for row in res["rows"]:
        r = {k: positive(k, row[k]) for k in ("nominal_in", "nominal_mm", "checked_mm")}
        for k in ("top_tension_kn", "largest_design_mpa"):
            r[k] = non_negative(k, row[k])
        mark = ' class="pick"' if r["nominal_in"] in picks else ""
        indices = {k: real(k, row[k]) for k in checks}
        failed = [name for k, name in checks.items() if not 0 <= indices[k] <= 1]
        verdict = "fails " + " and ".join(failed) if failed else "passes"
        cells = "".join(f"<td>{f3(u) if math.isfinite(u) and u >= 0 else 'invalid'}</td>" for u in indices.values())
        body.append(
            f"<tr{mark}><td>{r['nominal_in']:.3f}</td><td>{r['nominal_mm']:.2f}</td><td>{r['checked_mm']:.2f}</td>"
            f"<td>{r['top_tension_kn']:,.0f}</td>{cells}<td>{r['largest_design_mpa']:.1f}</td>"
            f"<td class=\"t\">{verdict}</td></tr>")
    note = ("<p class=\"tnote\">Utilisations: a value above 1.000 fails. Burst is the design pressure check with "
            f"f<sub>d</sub> = {BASE.f_d} (limit 0.80 f<sub>d</sub> p<sub>b</sub>). Collapse is the empty casing at "
            f"{BASE.depth_m:,.0f} m with the seamless factor 0.7. Pressure + tension is Equation (8) of API RP 1111 "
            "(2009), as the tool makes it, against 0.90. The checked wall is the nominal wall less the 1.0 mm allowance. The top tension uses the nominal "
            "wall. The largest design pressure is the burst limit 0.80 f<sub>d</sub> p<sub>b</sub>.</p>")
    return head + "\n" + "\n".join(body) + "\n</tbody>\n</table>\n" + note


def table_methods(res):
    names = {"rp1111": "API RP 1111 tools (pipeline riser factor 0.75)", "api_2rd": "API STD 2RD strategy (engine)",
             "dnv_f201": "DNV F201 strategy (engine)"}
    rows = []
    f = res["method_first_pass_in"]
    below_dnv = CANDIDATES_IN[CANDIDATES_IN.index(f["dnv_f201"]) - 1]
    for w in sorted({below_dnv, f["dnv_f201"], f["api_2rd"], res["first_pass_in"], res["next_in"]}):
        r = next(x for x in res["rows"] if x["nominal_in"] == w)
        m = res["methods"][str(w)]
        for key in ("rp1111", "api_2rd", "dnv_f201"):
            v = {"burst": r["burst"], "collapse": r["collapse"], "combined": r["combined"]} if key == "rp1111" else m[key]
            ok = "passes" if all(x is not None and x <= 1 for x in v.values()) else "fails"
            rows.append(f"<tr><td>{w:.3f}</td><td class=\"t\">{names[key]}</td><td>{f3(v['burst'])}</td>"
                        f"<td>{f3(v['collapse'])}</td><td>{f3(v['combined'])}</td><td class=\"t\">{ok}</td></tr>")
    head = ('<table id="table-7">\n<caption>Table 7. The same section and loads through two riser methods held in the engine</caption>\n'
            "<thead><tr><th>Nominal wall (in)</th><th class=\"t\">Method</th><th>Burst or containment</th>"
            "<th>Collapse, empty</th><th>Pressure + tension</th><th class=\"t\">Result</th></tr></thead>\n<tbody>")
    note = (f"<p class=\"tnote\">First passing candidate: API RP 1111 tools {res['first_pass_in']:.3f} in, "
            f"API STD 2RD strategy {f['api_2rd']:.3f} in, DNV F201 strategy {f['dnv_f201']:.3f} in. "
            "Each method scales its indices differently, so compare each with 1.000, not with each other. "
            "The DNV collapse column is the external interaction at zero tension. The 2RD pressure + tension index rises "
            "steeply on thin walls, because the pressure uses up most of the axial capacity that its Method 1 leaves for "
            "tension; \"none left\" means pressure alone uses it all. No live tool covers the two engine strategies yet.</p>")
    return head + "\n" + "\n".join(rows) + "\n</tbody>\n</table>\n" + note


def _poly(points, cls, extra=""):
    pts = " ".join(f"{x:.1f},{y:.1f}" for x, y in points)
    return f'<polyline fill="none" class="{cls}" stroke-width="3"{extra} points="{pts}"/>'


def _spread(labels, gap=17):
    """Move end labels apart vertically: labels are (y, svg_text_without_y) pairs."""
    labels = sorted(labels)
    placed = []
    for y, text in labels:
        if placed and y - placed[-1][0] < gap:
            y = placed[-1][0] + gap
        placed.append((y, text))
    return [text.format(y=f"{y:.1f}") for y, text in placed]


def figure_walls(res):
    """Plot results rows with positive walls and finite nonnegative real indices, including 2RD burst."""
    W, H, L, R, T, B = 760, 380, 70, 600, 30, 320
    x0, x1, y1 = 11.0, 21.0, 1.6
    X = lambda mm: L + (mm - x0) / (x1 - x0) * (R - L)
    Y = lambda u: B - u / y1 * (B - T)
    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="f2-t f2-d" '
           'xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13">']
    first = positive("first_pass_in", res["first_pass_in"])
    following = positive("next_in", res["next_in"])
    r = []
    for row in res["rows"]:
        point = {k: positive(k, row[k]) for k in ("nominal_in", "nominal_mm")}
        point.update({k: non_negative(k, row[k]) for k in ("burst", "collapse", "combined")})
        method = res["methods"][str(point["nominal_in"])]["api_2rd"]
        point["api_burst"] = non_negative("api_2rd burst", method["burst"])
        r.append(point)
    desc = "; ".join(f"{x['nominal_mm']:.2f} mm: burst {x['burst']:.3f}, collapse {x['collapse']:.3f}, "
                     f"pressure and tension {x['combined']:.3f}" for x in r)
    out.append('<title id="f2-t">Figure 2. Utilisation of each check against the nominal wall</title>')
    out.append(f'<desc id="f2-d">{desc}.</desc>')
    out.append(f'<rect class="c-bg" width="{W}" height="{H}"/>')
    for u in (0, 0.4, 0.8, 1.2, 1.6):
        out.append(f'<line class="c-grid" x1="{L}" x2="{R}" y1="{Y(u):.1f}" y2="{Y(u):.1f}"/>')
        out.append(f'<text class="c-mut" x="{L - 8}" y="{Y(u) + 4:.1f}" text-anchor="end">{u:.1f}</text>')
    for mm in range(12, 22, 2):
        out.append(f'<text class="c-mut" x="{X(mm):.1f}" y="{B + 18}" text-anchor="middle">{mm}</text>')
    out.append(f'<text class="c-ink" x="{(L + R) / 2:.0f}" y="{B + 40}" text-anchor="middle">Nominal wall (mm)</text>')
    out.append(f'<text class="c-ink" x="16" y="{(T + B) / 2:.0f}" text-anchor="middle" '
               f'transform="rotate(-90 16 {(T + B) / 2:.0f})">Utilisation</text>')
    out.append(f'<line class="c-base" x1="{L}" x2="{R}" y1="{Y(1):.1f}" y2="{Y(1):.1f}"/>')
    out.append(f'<text class="c-ink" x="{R - 4}" y="{Y(1) - 6:.1f}" text-anchor="end">limit 1.0</text>')
    series = [("burst", "l-s1", "Burst (tool)"), ("combined", "l-s2", "Pressure + tension (tool)"),
              ("collapse", "l-s3", "Collapse, empty (tool)")]
    labels = []
    for key, cls, label in series:
        pts = [(X(x["nominal_mm"]), Y(x[key])) for x in r]
        out.append(f'<g class="pt"><title>{label}</title>{_poly(pts, cls)}</g>')
        for x, y in pts:
            out.append(f'<circle class="m-{cls[2:]}" cx="{x:.1f}" cy="{y:.1f}" r="4"/>')
        labels.append((pts[-1][1] + 4, f'<text class="c-ink c-halo" x="{R + 8}" y="{{y}}">{label}</text>'))
    api = [(X(x["nominal_mm"]), Y(x["api_burst"])) for x in r]
    out.append(f'<g class="pt"><title>Burst, API STD 2RD strategy (engine)</title>'
               f'{_poly(api, "l-s1 dash")}</g>')
    labels.append((api[-1][1] + 4, f'<text class="c-mut c-halo" x="{R + 8}" y="{{y}}">Burst, 2RD (engine)</text>'))
    out.extend(_spread(labels))
    pick = next(x for x in r if x["nominal_in"] == first)
    nxt = next(x for x in r if x["nominal_in"] == following)
    for x, text in ((pick, f"{pick['nominal_mm']:.2f} mm: first pass, {pick['burst']:.3f}"),
                    (nxt, f"{nxt['nominal_mm']:.2f} mm: carried, {nxt['burst']:.3f}")):
        out.append(f'<line class="q80" x1="{X(x["nominal_mm"]):.1f}" x2="{X(x["nominal_mm"]):.1f}" '
                   f'y1="{T}" y2="{B}"/>')
    out.append(f'<text class="c-ink c-halo" x="{X(pick["nominal_mm"]) - 6:.1f}" y="{T + 14}" text-anchor="end">'
               f'{pick["nominal_mm"]:.2f} mm: first pass</text>')
    out.append(f'<text class="c-ink c-halo" x="{X(nxt["nominal_mm"]) + 6:.1f}" y="{T + 14}">'
               f'{nxt["nominal_mm"]:.2f} mm: carried</text>')
    out.append("</svg>")
    return ('<figure id="figure-2">\n<div class="fig-scroll">' + "\n".join(out) + "</div>\n"
            '<figcaption><p class="fig-title">Figure 2. Utilisation of each check against the nominal wall, '
            'worked case</p>Solid lines: the three API RP 1111 checks the live tools make (values in <a href="#table-5">Table 5</a>). '
            'Dashed: burst by the API STD 2RD strategy of the engine on the same section (<a href="#table-7">Table 7</a>). '
            'In the tool checks, burst controls every candidate; <a href="#table-7">Table 7</a> gives the other indices of the 2RD strategy. Drawn by <code>scripts/articles/tubular_wall.py</code> from digitalmodel '
            '<a href="#ref-3">[3]</a> to <a href="#ref-5">[5]</a>.</figcaption>\n</figure>')


def figure_along(res):
    """Figure 3: checks along the riser for the carried wall."""
    W, H, L, R, T, B = 760, 360, 70, 600, 30, 300
    data = res["along_next"]
    d1 = BASE.length_m
    X = lambda d: L + d / d1 * (R - L)
    Y = lambda u: B - u / 1.2 * (B - T)
    nxt = next(x for x in res["rows"] if x["nominal_in"] == res["next_in"])
    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="f3-t f3-d" '
           'xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13">']
    top, bot = data[0], data[-1]
    out.append(f'<title id="f3-t">Figure 3. Checks along the riser for the {nxt["nominal_mm"]:.2f} mm wall</title>')
    out.append(f'<desc id="f3-d">At the top: burst {top["burst"]:.3f}, pressure and tension {top["combined"]:.3f}, '
               f'collapse 0. At the wellhead, {d1:,.0f} m: burst {bot["burst"]:.3f}, pressure and tension '
               f'{bot["combined"]:.3f}, collapse of the empty casing {bot["collapse_empty"]:.3f}.</desc>')
    out.append(f'<rect class="c-bg" width="{W}" height="{H}"/>')
    for u in (0, 0.3, 0.6, 0.9, 1.2):
        out.append(f'<line class="c-grid" x1="{L}" x2="{R}" y1="{Y(u):.1f}" y2="{Y(u):.1f}"/>')
        out.append(f'<text class="c-mut" x="{L - 8}" y="{Y(u) + 4:.1f}" text-anchor="end">{u:.1f}</text>')
    for d in range(0, 1401, 200):
        out.append(f'<text class="c-mut" x="{X(d):.1f}" y="{B + 18}" text-anchor="middle">{d:,}</text>')
    out.append(f'<text class="c-ink" x="{(L + R) / 2:.0f}" y="{B + 40}" text-anchor="middle">'
               "Depth below the surface (m); the wellhead is at the right</text>")
    out.append(f'<text class="c-ink" x="16" y="{(T + B) / 2:.0f}" text-anchor="middle" '
               f'transform="rotate(-90 16 {(T + B) / 2:.0f})">Utilisation</text>')
    out.append(f'<line class="c-base" x1="{L}" x2="{R}" y1="{Y(1):.1f}" y2="{Y(1):.1f}"/>')
    out.append(f'<text class="c-ink" x="{R - 4}" y="{Y(1) - 6:.1f}" text-anchor="end">limit 1.0</text>')
    for key, cls, label in (("burst", "l-s1", "Burst, shut in"), ("combined", "l-s2", "Pressure + tension"),
                            ("collapse_empty", "l-s3", "Collapse, empty")):
        pts = [(X(p["depth_m"]), Y(p[key])) for p in data]
        out.append(f'<g class="pt"><title>{label}</title>{_poly(pts, cls)}</g>')
        out.append(f'<text class="c-ink c-halo" x="{R + 8}" y="{pts[-1][1] + 4:.1f}">{label}</text>')
    out.append("</svg>")
    return ('<figure id="figure-3">\n<div class="fig-scroll">' + "\n".join(out) + "</div>\n"
            f'<figcaption><p class="fig-title">Figure 3. Where each check is highest along the riser, '
            f'{nxt["nominal_mm"]:.2f} mm wall</p>Shut in: {BASE.design_mpa} MPa at the top plus an oil column of '
            f'{BASE.oil:,.0f} kg/m<sup>3</sup>, against seawater outside. Effective tension falls from '
            f'{top["tension_kn"]:,.0f} kN at the top to {bot["tension_kn"]:,.0f} kN at the wellhead (ttr_static_screen). '
            "Collapse assumes the casing is empty. The top governs burst and pressure + tension; the wellhead governs "
            'collapse. Drawn from digitalmodel <a href="#ref-3">[3]</a> and <a href="#ref-4">[4]</a>.</figcaption>\n</figure>')


def blocks(res):
    yield "table-candidates", table_candidates(res)
    yield "figure-walls", figure_walls(res)
    yield "figure-along", figure_along(res)
    yield "table-methods", table_methods(res)


def render(text, res):
    for name, body in blocks(res):
        start, end = f"<!-- gen:{name} -->", f"<!-- /gen:{name} -->"
        if text.count(start) != 1 or text.count(end) != 1:
            raise ValueError(f"Expected one {name} block")
        left, rest = text.split(start)
        _, right = rest.split(end)
        text = f"{left}{start}\n{body}\n{end}{right}"
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail on a stale page or engine record")
    args = parser.parse_args()
    res = results()
    record = json.dumps(res, indent=1, sort_keys=True) + "\n"
    original = PAGE.read_text(encoding="utf-8")
    text = render(original, res)
    if args.check:
        stale = [p for p, new in ((PAGE, text), (RECORD, record))
                 if not p.exists() or p.read_text(encoding="utf-8") != new]
        if stale:
            raise SystemExit("Stale: " + ", ".join(str(p.relative_to(ROOT)) for p in stale))
        return
    PAGE.write_text(text, encoding="utf-8")
    RECORD.parent.mkdir(parents=True, exist_ok=True)
    RECORD.write_text(record, encoding="utf-8")


if __name__ == "__main__":
    main()
