"""Build the LNG export terminals series: infographics, maps, charts, data tables, road map and reference lists.

Inputs live in ``assets/articles/lng-export-terminals-megaproject-cost-and-constraints/data``:

* ``lng_cost_reference_class.csv``: unedited worldenergydata export [90]
  (``python -m worldenergydata.cost.lng_reference_class out/``). Verify its
  digest against the original export in tests/js/lng-export-terminals.test.js.
  Appendix A lists chart conventions. Appendix B documents map updates.
* ``lng_cost_model.json``: written by digitalmodel
  (``python -m digitalmodel.economics.lng_terminal_cost``).
* ``lng_train_balance.json``: written by digitalmodel's train energy layer.
* ``lng_trade.json``: exported by worldenergydata
  (``python -m worldenergydata.cost.lng_trade``).
* ``lng_export_economics.json``: written by digitalmodel
  (``python -m digitalmodel.economics.lng_export_economics``).
* ``land_world_110m.json`` and ``land_gulf_50m.json``: simplified Natural Earth
  land (public domain), made by ``--land-source`` from the Natural Earth GeoJSON.

The series is five generated parts and four appendix pages (``PAGES``); Part 6 is
written by hand and only linked from the road map (``OTHER_PARTS``). Each generated block
replaces the text between ``<!-- gen:NAME -->`` and ``<!-- /gen:NAME -->`` on the one
page that carries it. Blocks are written with the series-wide numbers in ``FIGURES``,
``TABLES`` and ``SECTIONS``; ``relabel`` turns them into the numbers and links of the
page they land on. Appendix D holds the full source list, and every other page gets
the entries it cites, under the same numbers. Repeated values in prose use
``<!-- lng:KEY -->`` and ``<!-- /lng -->`` around the generated value. Run::

    uv run python scripts/generate_lng_terminal_figures.py
    uv run python scripts/generate_lng_terminal_figures.py --check

``--check`` fails if any page differs from a fresh generation.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from html import escape
from pathlib import Path

import lng_series_costs as costs
import lng_series_infographics as info

ROOT = Path(__file__).resolve().parents[1]
SLUG = "lng-export-terminals-megaproject-cost-and-constraints"
DATA = ROOT / "assets" / "articles" / SLUG / "data"
BLOG = ROOT / "content" / "blog"

# Page key -> file slug, name used in links from other pages
PAGES = {
    "1": (SLUG, "Part 1"),
    "2": ("what-an-lng-export-terminal-costs", "Part 2"),
    "3": ("what-gets-an-lng-terminal-built", "Part 3"),
    "4": ("where-us-lng-goes-and-what-a-cargo-is-worth", "Part 4"),
    "5": ("how-many-years-of-exports-pay-back-an-lng-terminal", "Part 5"),
    "A": ("lng-series-appendix-a-construction-cost-and-overruns", "Appendix A"),
    "B": ("lng-series-appendix-b-projects-maps-and-limits", "Appendix B"),
    "C": ("lng-series-appendix-c-operating-cost-exports-and-payback", "Appendix C"),
    "D": ("lng-series-appendix-d-method-limits-and-sources", "Appendix D"),
}
PARTS = (
    ("1", "One LNG export terminal in one picture: what it costs, what it earns and when it pays back"),
    ("2", "What an LNG export terminal costs per tonne of capacity"),
    ("3", "What gets an LNG terminal built: buyers, permits, lenders and builders"),
    ("4", "Where US LNG goes and what one cargo is worth"),
    ("5", "How many years of exports pay back an LNG terminal"),
)
# Published parts written by hand, outside this generator: number -> (file slug, title)
OTHER_PARTS = {
    "6": ("why-lng-terminals-overrun-reference-class", "Why LNG terminals overrun: a reference class from public projects"),
}
LATER = (
    ("7", "What an LNG terminal looks like: typical designs", "in preparation"),
    ("8", "Choosing the solution: onshore, nearshore or floating; train size; modular or stick-built", "planned"),
    ("9", "The sanctioned pipeline: what comes online from 2027", "planned"),
)
APPENDICES = (
    ("A", "Construction cost, overruns and the cost tool"),
    ("B", "Projects, maps and what limits a project"),
    ("C", "Operating cost, exports and payback"),
    ("D", "Method, limits and the full source list"),
)
# Series-wide number used in the code -> (page key, number on that page)
FIGURES = {
    1: ("A", "A1"), 2: ("2", "2"), 3: ("1", "2"), 4: ("B", "B1"), 5: ("B", "B2"), 6: ("B", "B3"), 7: ("A", "A2"),
    8: ("3", "2"), 9: ("2", "3"), 10: ("5", "2"), 11: ("4", "2"), 12: ("4", "3"), 13: ("C", "C1"), 14: ("5", "3"),
}
TABLES = {
    1: ("A", "A1"), 2: ("A", "A2"), 3: ("B", "B1"), 4: ("B", "B2"), 5: ("A", "A3"), 6: ("A", "A4"),
    7: ("A", "A5"), 8: ("A", "A6"), 9: ("C", "C1"), 10: ("C", "C2"),
}
SECTIONS = {  # anchor -> (page key, section label)
    "s1": ("A", "A1"), "s2": ("A", "A2"), "s2-data": ("A", "A2"), "s3": ("A", "A3"), "s3-now": ("A", "A3"), "s5": ("A", "A4"),
    "s2-map": ("B", "B1"), "s2-pipeline": ("B", "B2"), "s4": ("B", "B3"), "s6": ("C", "C1"), "s7": ("C", "C2"), "s8": ("D", "D2"),
}
# Generated block -> page that carries it
PLACEMENT = {
    "fig-info-1": "1", "fig-overall": "1", "fig-info-2": "2", "fig-tornado": "2", "fig-info-3": "3", "fig-facility": "3",
    "fig-info-4": "4", "fig-exports": "4", "fig-destinations": "4", "fig-info-5": "5", "fig-opex": "5", "fig-payback": "5",
    "fig-costs": "2", "tbl-rio": "A",
    "fig-growth": "A", "tbl-conditioned": "A", "tbl-factors": "A", "tbl-results": "A",
    "fig-operating": "B", "fig-postfid": "B", "fig-prefid": "B", "tbl-regions": "B", "tbl-pipeline": "B",
    "tbl-cargo": "C", "fig-delivered": "C", "tbl-payback": "C",
}
FONT = 'font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13"'

# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------


def num(value: float, places: int = 1) -> str:
    """Thousands separator, fixed places, and no negative zero."""
    text = f"{value:,.{places}f}"
    return "0" if text in ("-0", "-0.0") else text.replace("-", "\u2212")


def mtpa(value: float) -> str:
    text = f"{value:,.2f}".rstrip("0").rstrip(".")
    return text


def t(x: float, y: float, text: str, cls: str = "c-ink", anchor: str = "start", extra: str = "") -> str:
    anchor_attr = "" if anchor == "start" else f' text-anchor="{anchor}"'
    return f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}"{anchor_attr}{extra}>{escape(text)}</text>'


# ---------------------------------------------------------------------------
# Land outlines
# ---------------------------------------------------------------------------


def _dp(points: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Douglas-Peucker simplification of an open polyline."""
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-12
    best, index = -1.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        if norm > 1e-12:
            d = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / norm
        else:
            d = math.hypot(px - x1, py - y1)
        if d > best:
            best, index = d, i
    if best <= tol:
        return [points[0], points[-1]]
    left = _dp(points[: index + 1], tol)
    right = _dp(points[index:], tol)
    return left[:-1] + right


def _ring_area(ring: list[tuple[float, float]]) -> float:
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]))) / 2


def _clip(ring, bbox):
    """Sutherland-Hodgman clip of a polygon ring to a lon/lat rectangle."""
    w, s, e, n = bbox
    edges = (
        (lambda p: p[0] >= w, lambda a, b: (w, a[1] + (b[1] - a[1]) * (w - a[0]) / (b[0] - a[0]))),
        (lambda p: p[0] <= e, lambda a, b: (e, a[1] + (b[1] - a[1]) * (e - a[0]) / (b[0] - a[0]))),
        (lambda p: p[1] >= s, lambda a, b: (a[0] + (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]), s)),
        (lambda p: p[1] <= n, lambda a, b: (a[0] + (b[0] - a[0]) * (n - a[1]) / (b[1] - a[1]), n)),
    )
    out = list(ring)
    for inside, cross in edges:
        if not out:
            break
        src, out = out, []
        prev = src[-1]
        for cur in src:
            if inside(cur):
                if not inside(prev):
                    out.append(cross(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cross(prev, cur))
            prev = cur
    return out


def prep_land(source: Path, out: Path, *, tol: float, min_area: float, bbox=None) -> int:
    geo = json.loads(source.read_text(encoding="utf-8"))
    rings = []
    for feature in geo["features"]:
        geom = feature["geometry"]
        polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for poly in polys:
            outer = [(float(x), float(y)) for x, y in poly[0]]
            if bbox:
                w, s, e, n = bbox
                xs = [p[0] for p in outer]
                ys = [p[1] for p in outer]
                if max(xs) < w or min(xs) > e or max(ys) < s or min(ys) > n:
                    continue
                outer = _clip(outer, bbox)
                if len(outer) < 3:
                    continue
            if _ring_area(outer) < min_area:
                continue
            simple = _dp(outer, tol)
            if len(simple) >= 4:
                rings.append([[round(x, 2), round(y, 2)] for x, y in simple])
    out.write_text(
        json.dumps(
            {
                "source": "Natural Earth " + source.stem + " (public domain), simplified",
                "tolerance_deg": tol,
                "rings": rings,
            },
            separators=(",", ":"),
        )
        + "\n",
        encoding="utf-8",
    )
    return len(rings)


class Projection:
    """Equirectangular projection of a lon/lat window onto a pixel box."""

    def __init__(self, west, east, south, north, x0, y0, width):
        self.west, self.east, self.south, self.north = west, east, south, north
        self.x0, self.y0 = x0, y0
        self.k = width / (east - west)
        self.width = width
        self.height = (north - south) * self.k

    def __call__(self, lon: float, lat: float) -> tuple[float, float]:
        return self.x0 + (lon - self.west) * self.k, self.y0 + (self.north - lat) * self.k

    def inside(self, lon: float, lat: float) -> bool:
        return self.west <= lon <= self.east and self.south <= lat <= self.north


def land_path(rings, proj: Projection) -> str:
    parts = []
    for ring in rings:
        pts = [proj(x, y) for x, y in ring]
        parts.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z")
    return "".join(parts)


# ---------------------------------------------------------------------------
# Bubble maps
# ---------------------------------------------------------------------------

LAYER_LABEL = {
    "operating": "Operating",
    "post_fid": "Sanctioned, not yet in full operation",
    "pre_fid": "Before FID, in development",
}
LEGEND_LABEL = {"operating": "Operating", "post_fid": "Sanctioned (post-FID)", "pre_fid": "Before FID"}
LAYER_CLASS = {"operating": "bb-op", "post_fid": "bb-fid", "pre_fid": "bb-pre"}
WORLD = (-160.0, 155.0, -42.0, 72.0)
GULF = (-98.2, -88.6, 25.4, 31.0)
RADIUS_K = 3.0  # px per sqrt(mtpa) on the world map


def radius(capacity: float, k: float = RADIUS_K) -> float:
    return max(2.2, k * math.sqrt(capacity))


def bubble(cls: str, x: float, y: float, r: float, title: str) -> str:
    dot = f'<circle class="bb-dot" cx="{x:.1f}" cy="{y:.1f}" r="1.6"/>' if cls == "bb-fid" else ""
    return (
        f'<g class="pt"><title>{escape(title)}</title>'
        f'<circle class="{cls}" cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}"/>{dot}</g>'
    )


def _place_labels(items, boxes, width_px, top, bottom, left, right, size=12):
    """Greedy label placement: try eight spots around each bubble, biggest first."""
    placed = []
    for name, x, y, r in items:
        w, h = 0.55 * size * len(name) + 4, size + 2
        for dx, dy, anchor in (
            (r + 3, 4, "start"),
            (-r - 3, 4, "end"),
            (0, -r - 4, "middle"),
            (0, r + 13, "middle"),
            (r + 2, -r, "start"),
            (-r - 2, -r, "end"),
            (r + 2, r + 10, "start"),
            (-r - 2, r + 10, "end"),
            (0, -r - 20, "middle"),
            (0, r + 29, "middle"),
            (r + 2, -r - 16, "start"),
            (r + 2, r + 26, "start"),
        ):
            lx = x + dx
            x1 = lx if anchor == "start" else lx - w if anchor == "end" else lx - w / 2
            y1 = y + dy - 11
            box = (x1, y1, x1 + w, y1 + h)
            if box[0] < left or box[2] > right or box[1] < top or box[3] > bottom:
                continue
            if any(not (box[2] < b[0] or box[0] > b[2] or box[3] < b[1] or box[1] > b[3]) for b in boxes):
                continue
            boxes.append(box)
            placed.append(t(lx, y + dy, name, "c-ink c-halo", anchor, f' font-size="{size}"'))
            break
    return placed


def short_name(name: str) -> str:
    name = re.sub(r"\s*\((?:Trains?|Phase)[^)]*\)", "", name)
    for old, new in (
        (" LNG", ""),
        ("Liquefaction ", ""),
        ("Phase ", "P"),
        ("Trains ", "T"),
        ("Train ", "T"),
        ("Qatar North Field", "North Field"),
        ("Energia Costa Azul", "Costa Azul"),
        ("Greater Tortue Ahmeyim", "Tortue"),
    ):
        name = name.replace(old, new)
    return name.strip()


def bubble_map(fig_id: str, title: str, desc: str, layers: list[dict], which: tuple[str, ...], *, define_land: bool, labels: int) -> str:
    world = json.loads((DATA / "land_world_110m.json").read_text(encoding="utf-8"))
    gulf = json.loads((DATA / "land_gulf_50m.json").read_text(encoding="utf-8"))
    W = 760
    proj = Projection(*WORLD, x0=10, y0=46, width=740)
    map_bottom = proj.y0 + proj.height
    gulf_proj = Projection(*GULF, x0=10, y0=map_bottom + 28, width=384)
    inset_bottom = gulf_proj.y0 + gulf_proj.height
    H = int(inset_bottom + 40)
    pts = [p for p in layers if p["LAYER"] in which]
    total = {k: sum(float(p["CAPACITY_MTPA"]) for p in pts if p["LAYER"] == k) for k in which}
    out = [
        f'<svg class="chart map" viewBox="0 0 {W} {H}" role="img" aria-labelledby="{fig_id}-t {fig_id}-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        f'<title id="{fig_id}-t">{escape(title)}</title>',
        f'<desc id="{fig_id}-d">{escape(desc)}</desc>',
        f'<rect class="c-bg" width="{W}" height="{H}"/>',
    ]
    clip_w, clip_g = f"{fig_id}-cw", f"{fig_id}-cg"
    out.append(
        f'<defs><clipPath id="{clip_w}"><rect x="{proj.x0}" y="{proj.y0}" width="{proj.width:.1f}" height="{proj.height:.1f}"/></clipPath>'
        f'<clipPath id="{clip_g}"><rect x="{gulf_proj.x0}" y="{gulf_proj.y0}" width="{gulf_proj.width:.1f}" height="{gulf_proj.height:.1f}"/></clipPath></defs>'
    )
    out.append(f'<rect class="m-sea" x="{proj.x0}" y="{proj.y0}" width="{proj.width:.1f}" height="{proj.height:.1f}"/>')
    if define_land:
        out.append(f'<path id="lng-land-world" class="m-land" clip-path="url(#{clip_w})" d="{land_path(world["rings"], proj)}"/>')
    else:
        out.append(f'<use class="m-land" href="#lng-land-world" clip-path="url(#{clip_w})"/>')
    # Gulf inset frame on the world map
    gx1, gy1 = proj(GULF[0], GULF[3])
    gx2, gy2 = proj(GULF[1], GULF[2])
    out.append(f'<rect class="m-frame" x="{gx1:.1f}" y="{gy1:.1f}" width="{gx2 - gx1:.1f}" height="{gy2 - gy1:.1f}"/>')
    order = {"pre_fid": 0, "post_fid": 1, "operating": 2}
    world_pts = sorted(pts, key=lambda p: (order[p["LAYER"]], -float(p["CAPACITY_MTPA"])))
    boxes = []
    world_items = []
    for p in world_pts:
        lon, lat, cap = float(p["LON"]), float(p["LAT"]), float(p["CAPACITY_MTPA"])
        if not proj.inside(lon, lat):
            raise ValueError(f"{p['ID']} outside the world window")
        x, y = proj(lon, lat)
        r = radius(cap)
        in_gulf = GULF[0] <= lon <= GULF[1] and GULF[2] <= lat <= GULF[3]
        label = f"{p['NAME']}, {p['COUNTRY']}: {mtpa(cap)} mtpa, {LAYER_LABEL[p['LAYER']].lower()}"
        out.append(bubble(LAYER_CLASS[p["LAYER"]], x, y, r, label))
        boxes.append((x - 2, y - 2, x + 2, y + 2))
        if not in_gulf:
            world_items.append((cap, short_name(p["NAME"]), x, y, r))
    # Country totals outside the Gulf box label the world map; projects label the inset
    by_country: dict[str, list] = {}
    for p in pts:
        lon, lat = float(p["LON"]), float(p["LAT"])
        if GULF[0] <= lon <= GULF[1] and GULF[2] <= lat <= GULF[3]:
            continue
        by_country.setdefault(p["COUNTRY"], []).append(p)
    country_items = []
    for country, members in by_country.items():
        if country == "United States":
            continue  # spread from Alaska to the East Coast; the Gulf panel carries the US
        cap = sum(float(m["CAPACITY_MTPA"]) for m in members)
        anchor = max(members, key=lambda m: float(m["CAPACITY_MTPA"]))
        x, y = proj(float(anchor["LON"]), float(anchor["LAT"]))
        big = radius(float(anchor["CAPACITY_MTPA"]))
        country_items.append((cap, f"{country} {mtpa(round(cap, 1))}", x, y, big))
    country_items.sort(reverse=True)
    out += _place_labels([(n, x, y, r) for _, n, x, y, r in country_items[:labels]], boxes, W, proj.y0, map_bottom, proj.x0, proj.x0 + proj.width)
    # Gulf inset
    out.append(f'<rect class="m-sea" x="{gulf_proj.x0}" y="{gulf_proj.y0}" width="{gulf_proj.width:.1f}" height="{gulf_proj.height:.1f}"/>')
    out.append(f'<path class="m-land" clip-path="url(#{clip_g})" d="{land_path(gulf["rings"], gulf_proj)}"/>')
    out.append(f'<rect class="m-frame" x="{gulf_proj.x0}" y="{gulf_proj.y0}" width="{gulf_proj.width:.1f}" height="{gulf_proj.height:.1f}"/>')
    out.append(t(gulf_proj.x0, gulf_proj.y0 - 8, "US Gulf Coast, enlarged (bubbles at the same scale)", "c-ink", extra=' font-weight="600"'))
    gboxes, gitems = [], []
    gulf_pts = [p for p in world_pts if GULF[0] <= float(p["LON"]) <= GULF[1] and GULF[2] <= float(p["LAT"]) <= GULF[3]]
    for p in gulf_pts:
        cap = float(p["CAPACITY_MTPA"])
        x, y = gulf_proj(float(p["LON"]), float(p["LAT"]))
        r = radius(cap)
        out.append(bubble(LAYER_CLASS[p["LAYER"]], x, y, r, f"{p['NAME']}: {mtpa(cap)} mtpa, {LAYER_LABEL[p['LAYER']].lower()}"))
        gboxes.append((x - 2, y - 2, x + 2, y + 2))
        gitems.append((cap, f"{short_name(p['NAME'])} {mtpa(cap)}", x, y, r))
    gitems.sort(reverse=True)
    out += _place_labels([(n, x, y, r) for _, n, x, y, r in gitems], gboxes, W, gulf_proj.y0, inset_bottom, gulf_proj.x0, gulf_proj.x0 + gulf_proj.width)
    # Legend and totals, right of the inset
    lx, ly = 420, gulf_proj.y0 + 6
    out.append(t(lx, ly, "Bubble area is nameplate capacity", "c-ink", extra=' font-weight="600"'))
    for i, cap in enumerate((1, 5, 15, 30)):
        cx = lx + 18 + i * 62
        out.append(f'<circle class="bb-key" cx="{cx:.1f}" cy="{ly + 34:.1f}" r="{radius(cap):.1f}"/>')
        out.append(t(cx, ly + 66, f"{cap} mtpa", "c-mut", "middle"))
    y = ly + 96
    for k in which:
        cls = LAYER_CLASS[k]
        out.append(f'<circle class="{cls}" cx="{lx + 8}" cy="{y - 5}" r="7"/>')
        if cls == "bb-fid":
            out.append(f'<circle class="bb-dot" cx="{lx + 8}" cy="{y - 5}" r="1.6"/>')
        n = sum(1 for p in pts if p["LAYER"] == k)
        out.append(t(lx + 22, y, f"{LEGEND_LABEL[k]}: {mtpa(round(total[k], 1))} mtpa, {n}"))
        y += 22
    out.append(t(lx, y + 4, "Figures: mtpa, then number of entries.", "c-mut", extra=' font-size="12"'))
    out.append(t(lx, y + 20, "World labels: country totals outside the US Gulf.", "c-mut", extra=' font-size="12"'))
    out.append(t(lx, y + 36, "Map: Natural Earth, equirectangular.", "c-mut", extra=' font-size="12"'))
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Region grouping for the overall table
# ---------------------------------------------------------------------------

REGION_GROUPS = (
    ("North America", {"United States", "Canada", "Mexico"}),
    ("Middle East", {"Qatar", "United Arab Emirates", "Oman", "Yemen"}),
    ("Australia and Asia Pacific", {"Australia", "Papua New Guinea", "Indonesia", "Malaysia", "Brunei", "Timor-Leste"}),
    ("Africa", {"Mozambique", "Nigeria", "Algeria", "Egypt", "Angola", "Equatorial Guinea", "Cameroon", "Gabon", "Tanzania", "Mauritania and Senegal", "Republic of the Congo", "Congo", "Libya"}),
    ("Russia and Europe", {"Russia", "Norway"}),
    ("Latin America and Caribbean", {"Peru", "Trinidad and Tobago", "Argentina", "Suriname"}),
)


def region_group(country: str) -> str:
    for name, members in REGION_GROUPS:
        if country in members:
            return name
    raise KeyError(f"no region group for {country!r}")


def html_table(table_id: str, caption: str, head: list[str], body: list[str], note: str, left: set[int] = frozenset()) -> str:
    tcls = ' class="t"'
    ths = "".join(
        f'<th scope="col"{tcls if i in left else ""}>{escape(h)}</th>' for i, h in enumerate(head)
    )
    return (
        '<div class="tbl-scroll">\n'
        f'<table id="{table_id}">\n<caption>{caption}</caption>\n'
        f"<thead><tr>{ths}</tr></thead>\n<tbody>\n" + "\n".join(body) + "\n</tbody>\n</table>\n"
        f'<p class="tnote">{note}</p>\n</div>'
    )


def row(cells: list[str], left: set[int] = frozenset(), header_first: bool = False) -> str:
    out = []
    for i, c in enumerate(cells):
        cls = ' class="t"' if i in left else ""
        if i == 0 and header_first:
            out.append(f'<th scope="row">{c}</th>')
        else:
            out.append(f"<td{cls}>{c}</td>")
    return "<tr>" + "".join(out) + "</tr>"


def grp(text: str, span: int) -> str:
    return f'<tr class="grp"><th colspan="{span}" scope="rowgroup">{escape(text)}</th></tr>'


# ---------------------------------------------------------------------------
# Growth strip plot and tornado
# ---------------------------------------------------------------------------


def growth_strip(model: dict, ref: list[dict]) -> str:
    names = {r["LNG_PROJECT_ID"]: short_name(r["LNG_PROJECT"]) for r in ref}
    rows_ = [
        ("north_america", "Completed, North America"),
        ("outside_north_america", "Completed, outside North America"),
    ]
    lo, hi = -10.0, 60.0
    all_vals = [v for k, _ in rows_ for v in model["overrun"][k]["growth_pct"].values()]
    hi = max(hi, math.ceil(max(all_vals) / 10) * 10)
    x0, x1 = 250.0, 740.0
    X = lambda v: x0 + (v - lo) / (hi - lo) * (x1 - x0)
    band = 44 + 18 * max(model["overrun"][k]["n"] for k, _ in rows_)
    H = 70 + band * len(rows_) + 60
    out = [
        f'<svg class="chart" viewBox="0 0 760 {H}" role="img" aria-labelledby="fg-t fg-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
    ]
    desc = []
    for k, label in rows_:
        o = model["overrun"][k]
        vals = ", ".join(f"{names.get(pid, pid)} {num(v, 0)}%" for pid, v in sorted(o["growth_pct"].items(), key=lambda kv: kv[1]))
        desc.append(f"{label}: {o['n']} projects, median {num(o['quantiles']['P50'], 0)}%, 80th percentile {num(o['quantiles']['P80'], 0)}%. {vals}.")
    out.append('<title id="fg-t">Figure 7. Cost growth after FID on completed LNG projects, like for like</title>')
    out.append(f'<desc id="fg-d">Strip plot of cost growth from FID budget to latest reported cost, percent. {escape(" ".join(desc))}</desc>')
    out.append(f'<rect class="c-bg" width="760" height="{H}"/>')
    top = 50
    for v in range(int(lo), int(hi) + 1, 10):
        out.append(f'<line class="c-grid" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{top}" y2="{top + band * len(rows_)}"/>')
        out.append(t(X(v), top + band * len(rows_) + 18, f"{v}%", "c-mut", "middle"))
    out.append(f'<line class="c-base" x1="{X(0):.1f}" x2="{X(0):.1f}" y1="{top - 6}" y2="{top + band * len(rows_)}"/>')
    out.append(t(X(0), top - 12, "on budget", "c-mut", "middle"))
    out.append(t((x0 + x1) / 2, top + band * len(rows_) + 42, "Growth from FID to latest cost, same currency and scope", "c-ink", "middle"))
    for i, (k, label) in enumerate(rows_):
        o = model["overrun"][k]
        yb = top + i * band
        if i % 2 == 0:
            out.append(f'<rect class="c-band" x="0" y="{yb}" width="760" height="{band}"/>')
        out.append(t(16, yb + 30, label, "c-ink", extra=' font-weight="600"'))
        out.append(t(16, yb + 50, f"{o['n']} projects", "c-mut"))
        out.append(t(16, yb + 68, f"median {num(o['quantiles']['P50'], 0)}%, P80 {num(o['quantiles']['P80'], 0)}%", "c-mut"))
        yc = yb + band / 2
        close = X(o["quantiles"]["P80"]) - X(o["quantiles"]["P50"]) < 30
        for q, cls in (("P50", "q50"), ("P80", "q80")):
            xq = X(o["quantiles"][q])
            out.append(f'<line class="{cls}" x1="{xq:.1f}" x2="{xq:.1f}" y1="{yb + 12}" y2="{yb + band - 12}"/>')
            anchor = ("end" if q == "P50" else "start") if close else "middle"
            out.append(t(xq, yb + band - 2, q, "c-mut", anchor, ' font-size="11"'))
        items = sorted(o["growth_pct"].items(), key=lambda kv: kv[1])
        # Give each project its own label row, including ties at zero growth.
        boxes = []
        label_items = []
        for level, (pid, v) in enumerate(items):
            cy = yc + (level - (len(items) - 1) / 2) * 18
            out.append(f'<g class="pt"><title>{escape(names[pid])}: {num(v, 1)}%</title><circle class="g-dot" cx="{X(v):.1f}" cy="{cy:.1f}" r="5"/></g>')
            boxes.append((X(v) - 5, cy - 5, X(v) + 5, cy + 5))
            label_items.append((names[pid], X(v), cy, 5.0))
        out.extend(_place_labels(label_items, boxes, 760, yb + 2, yb + band - 14, 250, 752, size=11))
    out.append("</svg>")
    return "\n".join(out)


def growth_values(model: dict, ref: list[dict]) -> str:
    names = {r["LNG_PROJECT_ID"]: short_name(r["LNG_PROJECT"]) for r in ref}
    parts = []
    for k, label in (("north_america", "North America"), ("outside_north_america", "Elsewhere")):
        items = sorted(model["overrun"][k]["growth_pct"].items(), key=lambda kv: (kv[1], names[kv[0]]))
        parts.append(f"{label}: " + ", ".join(f"{escape(names[p])} {num(v, 1)}%" for p, v in items) + ".")
    return " ".join(parts)


def tornado_label(factor: str, model: dict) -> str:
    established = {f["factor"]: f["range_excludes_one"] for f in model["factors"]}
    if factor.startswith("Region: "):
        region = factor.split(": ", 1)[1]
        return "In Australia" if region == "australia" else "In another region"
    key = {"Brownfield": "brownfield", "Floating": "floating"}.get(factor)
    if key and not established[key]:
        return f"{factor} (range includes no change)"
    return factor


def tornado(model: dict) -> str:
    bars = model["sensitivity"]
    base = model["typical"]["total_usd_bn"]
    lo = min(b["low_usd_bn"] for b in bars)
    hi = max(b["high_usd_bn"] for b in bars)
    lo, hi = math.floor(lo / 5) * 5, math.ceil(hi / 5) * 5
    x0, x1 = 250.0, 720.0
    X = lambda v: x0 + (v - lo) / (hi - lo) * (x1 - x0)
    rh = 40
    top = 60
    H = top + rh * len(bars) + 56
    desc = "; ".join(f"{tornado_label(b['factor'], model)}: {num(b['low_usd_bn'])} to {num(b['high_usd_bn'])} billion" for b in bars)
    out = [
        f'<svg class="chart" viewBox="0 0 760 {H}" role="img" aria-labelledby="ft-t ft-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        '<title id="ft-t">Figure 9. What moves the cost of a typical 10 mtpa terminal: one factor at a time</title>',
        f'<desc id="ft-d">Tornado chart in 2026 US dollars, billions. Base estimate {num(base)} billion. {escape(desc)}.</desc>',
        f'<rect class="c-bg" width="760" height="{H}"/>',
    ]
    step = 5 if hi - lo <= 40 else 10
    v = lo
    while v <= hi + 1e-9:
        out.append(f'<line class="c-grid" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{top - 6}" y2="{top + rh * len(bars)}"/>')
        out.append(t(X(v), top + rh * len(bars) + 18, num(v, 0), "c-mut", "middle"))
        v += step
    out.append(f'<line class="c-base" x1="{X(base):.1f}" x2="{X(base):.1f}" y1="{top - 14}" y2="{top + rh * len(bars)}"/>')
    out.append(t(X(base), top - 20, f"base {num(base)}", "c-ink", "middle", ' font-weight="600"'))
    out.append(t((x0 + x1) / 2, top + rh * len(bars) + 44, "Total cost, 2026 USD billion (one factor changed at a time; do not add the bars)", "c-ink", "middle"))
    for i, b in enumerate(bars):
        y = top + i * rh
        out.append(t(238, y + 18, tornado_label(b["factor"], model), "c-ink", "end"))
        if b["note"]:
            note = b["note"].replace("of completed North American projects", "of completed, North America")
            out.append(t(238, y + 33, note, "c-mut", "end", ' font-size="11"'))
        a, c = X(b["low_usd_bn"]), X(b["high_usd_bn"])
        out.append(f'<g class="pt"><title>{escape(tornado_label(b["factor"], model))}: {num(b["low_usd_bn"])} to {num(b["high_usd_bn"])} bn</title>')
        if b["low_usd_bn"] < base - 1e-9:
            out.append(f'<rect class="t-lo" x="{a:.1f}" y="{y + 6}" width="{max(1.0, X(base) - a):.1f}" height="18" rx="2"/>')
        if b["high_usd_bn"] > base + 1e-9:
            out.append(f'<rect class="t-hi" x="{X(base):.1f}" y="{y + 6}" width="{max(1.0, c - X(base)):.1f}" height="18" rx="2"/>')
        out.append("</g>")
        if b["low_usd_bn"] < base - 0.05:
            out.append(t(a - 4, y + 20, num(b["low_usd_bn"]), "c-ink", "end"))
        if b["high_usd_bn"] > base + 0.05:
            out.append(t(c + 4, y + 20, num(b["high_usd_bn"]), "c-ink"))
    out.append(f'<rect class="t-lo" x="250" y="14" width="14" height="12" rx="2"/>{t(270, 25, "lowers the cost")}')
    out.append(f'<rect class="t-hi" x="400" y="14" width="14" height="12" rx="2"/>{t(420, 25, "raises the cost")}')
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Typical facility infographic
# ---------------------------------------------------------------------------

AREA_SHARES = (  # OIES NG 83 (2014), Figure 7: share of plant cost by area, percent
    ("gas_treatment", "Gas treatment", 7),
    ("fractionation", "Fractionation", 3),
    ("liquefaction", "Liquefaction", 28),
    ("refrigeration", "Refrigeration", 14),
    ("utilities", "Utilities and power", 20),
    ("offsites", "Tanks, jetty, flare", 27),
    ("site", "Site preparation", 1),
)


def facility(model: dict, train: dict) -> str:
    total = model["typical"]["total_usd_bn"]
    bn = {k: total * s / 100 for k, _, s in AREA_SHARES}
    per = train["per_train"]
    W, H = 760, 700
    o = [
        f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="fx-t fx-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        '<title id="fx-t">Figure 8. A typical two-train Gulf Coast terminal: where the money goes and where the limits bite</title>',
    ]
    d = (
        f"Schematic site plan of a 10 mtpa terminal with two 5 mtpa trains, estimated at {num(total)} billion 2026 US dollars by the cost tool. "
        f"Feed gas arrives by pipeline from the left. Gas treatment and fractionation, {num(bn['gas_treatment'] + bn['fractionation'])} billion. "
        f"Two liquefaction trains with their refrigeration compressors, {num(bn['liquefaction'] + bn['refrigeration'])} billion; each train needs about {num(per['shaft_power_mw'], 0)} MW of compression and burns about {num(per['fuel_share_of_feed'] * 100)} percent of its feed as driver fuel. "
        f"Utilities and power, {num(bn['utilities'])} billion. Tanks, jetty and flare, {num(bn['offsites'])} billion; the tanks hold about {num(train['storage_hours'], 0)} hours of output and the plant fills about {num(train['cargoes_per_year'], 0)} cargoes a year. "
        "Numbered markers place the limits: 1 offtake contracts and financing, 2 permits, 3 contractors and labour, 4 long-lead equipment, 5 feed gas and pipeline, 6 hurricanes and surge, 7 power and emissions. The key below the drawing explains each."
    )
    o.append(f'<desc id="fx-d">{escape(d)}</desc>')
    o.append(f'<rect class="c-bg" width="{W}" height="{H}"/>')
    o.append('<defs><marker id="fx-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="c-arrow" d="M0 0L10 5L0 10Z"/></marker></defs>')
    # FID gate banner
    o.append('<rect class="gate" x="10" y="12" width="740" height="40" rx="6"/>')
    o.append(t(380, 30, "FID gate: nothing below is built until contracts, finance and permits are in place", "c-ink", "middle", ' font-weight="600"'))
    o.append(t(380, 46, "sale and purchase agreements for most of the output · project finance · FERC approval for this onshore site · DOE export approval", "c-mut", "middle", ' font-size="12"'))
    marks = []

    def mark(n: int, x: float, y: float) -> None:
        marks.append(f'<g class="mk"><circle cx="{x:.1f}" cy="{y:.1f}" r="11"/><text x="{x:.1f}" y="{y + 4.5:.1f}" text-anchor="middle">{n}</text></g>')

    mark(1, 26, 32)
    mark(2, 734, 32)
    # Site boundary and coast
    o.append('<rect class="site" x="96" y="70" width="520" height="330" rx="8"/>')
    o.append(t(104, 88, "Plant site (raised grade)", "c-mut", extra=' font-size="12"'))
    o.append('<path class="sea" d="M616 70 H750 V400 H616 Z"/>')
    o.append(t(683, 88, "Ship channel", "c-mut", "middle", ' font-size="12"'))
    o.append('<line class="wall" x1="612" y1="70" x2="612" y2="400"/>')
    o.append(t(604, 392, "floodwall", "c-mut", "end", ' font-size="11"'))
    mark(6, 612, 236)
    # Feed gas pipeline
    o.append('<line class="c-flow" x1="10" y1="150" x2="118" y2="150" marker-end="url(#fx-ar)"/>')
    o.append(t(12, 140, "Feed gas", "c-ink", extra=' font-weight="600"'))
    o.append(t(12, 172, "pipeline,", "c-mut", extra=' font-size="12"'))
    o.append(t(12, 186, "outside plant cost", "c-mut", extra=' font-size="12"'))
    mark(5, 60, 214)

    def block(x, y, w, h, title, sub, value):
        o.append(f'<rect class="b-in" x="{x}" y="{y}" width="{w}" height="{h}" rx="6"/>')
        o.append(t(x + w / 2, y + 20, title, "c-ink", "middle", ' font-weight="600"'))
        if sub:
            o.append(t(x + w / 2, y + 36, sub, "c-mut", "middle", ' font-size="11.5"'))
        o.append(t(x + w / 2, y + h - 10, value, "c-ink", "middle", ' font-weight="700"'))

    block(120, 110, 120, 90, "Pre-treatment", "acid gas, water, mercury", f"USD {num(bn['gas_treatment'] + bn['fractionation'])} bn")
    o.append('<line class="c-flow" x1="240" y1="150" x2="262" y2="130" marker-end="url(#fx-ar)"/>')
    o.append('<line class="c-flow" x1="240" y1="160" x2="262" y2="222" marker-end="url(#fx-ar)"/>')
    for i, y in enumerate((96, 190)):
        o.append(f'<rect class="b-in" x="264" y="{y}" width="190" height="80" rx="6"/>')
        o.append(t(359, y + 20, f"Train {i + 1}: 5 mtpa", "c-ink", "middle", ' font-weight="600"'))
        o.append(t(359, y + 37, f"about {num(per['shaft_power_mw'], 0)} MW of compression", "c-mut", "middle", ' font-size="11.5"'))
        o.append(t(359, y + 53, f"fuel about {num(per['fuel_share_of_feed'] * 100)}% of feed", "c-mut", "middle", ' font-size="11.5"'))
    o.append(t(359, 290, f"Both trains: USD {num(bn['liquefaction'] + bn['refrigeration'])} bn", "c-ink", "middle", ' font-weight="700"'))
    mark(4, 460, 104)
    block(120, 306, 334, 80, "Utilities and power", "generation, cooling, water, nitrogen, air", f"USD {num(bn['utilities'])} bn")
    mark(7, 446, 314)
    # Tanks and jetty
    for cx in (500, 560):
        o.append(f'<circle class="tank" cx="{cx}" cy="150" r="26"/>')
    o.append(t(530, 196, "2 tanks", "c-ink", "middle", ' font-weight="600"'))
    o.append(t(530, 212, f"about {num(train['storage_hours'], 0)} h of output", "c-mut", "middle", ' font-size="11.5"'))
    o.append('<line class="c-flow" x1="454" y1="136" x2="472" y2="146" marker-end="url(#fx-ar)"/>')
    o.append('<line class="c-flow" x1="454" y1="230" x2="476" y2="168" marker-end="url(#fx-ar)"/>')
    o.append('<rect class="b-in" x="474" y="240" width="130" height="60" rx="6"/>')
    o.append(t(539, 260, "Flare", "c-ink", "middle", ' font-weight="600"'))
    o.append(t(539, 290, f"Offsites: USD {num(bn['offsites'])} bn", "c-ink", "middle", ' font-weight="700"'))
    o.append('<line class="jetty" x1="586" y1="150" x2="660" y2="150"/>')
    o.append('<path class="ship" d="M650 162 h84 l-10 22 h-64 z"/>')
    o.append(t(683, 204, "jetty and carrier", "c-mut", "middle", ' font-size="11.5"'))
    o.append(t(683, 220, f"about {num(train['cargoes_per_year'], 0)} cargoes", "c-mut", "middle", ' font-size="11.5"'))
    o.append(t(683, 236, "a year", "c-mut", "middle", ' font-size="11.5"'))
    mark(3, 104, 400)
    o.extend(marks)
    # Cost stack
    y0 = 430
    o.append(t(10, y0, f"Where the USD {num(total)} bn goes (split by published average shares of plant cost)", "c-ink", extra=' font-weight="600"'))
    x = 10.0
    scale = 740 / total
    for i, (k, label, s) in enumerate(AREA_SHARES):
        w = bn[k] * scale
        cls = "stk-a" if i % 2 == 0 else "stk-b"
        o.append(f'<g class="pt"><title>{escape(label)}: {s}%, USD {num(bn[k])} bn</title><rect class="{cls}" x="{x:.1f}" y="{y0 + 10}" width="{w:.1f}" height="26"/></g>')
        if w > 70:
            o.append(t(x + w / 2, y0 + 28, f"{label} {s}%", "c-ink", "middle", ' font-size="11.5"'))
        x += w
    o.append(t(10, y0 + 54, "Narrow segments: gas treatment 7%, fractionation 3%, site preparation 1%.", "c-mut", extra=' font-size="11.5"'))
    o.append(t(10, y0 + 70, "The total follows the bases projects reported, some with a feed pipeline or financing costs. The split uses plant-only shares.", "c-mut", extra=' font-size="11.5"'))
    # Key
    keys = (
        "1 Offtake and finance: long-term sales contracts and lenders set the FID date.",
        "2 Permits: FERC approves this onshore terminal. DOE authorises gas exports.",
        "3 Contractors and labour: few LNG builders; construction is about a third of cost.",
        "4 Long-lead items: main cryogenic heat exchanger and refrigeration compressors.",
        "5 Feed gas: each terminal needs its own large pipeline and gas supply.",
        "6 Hurricanes and surge: raised grade, floodwall and storm-ready power.",
        "7 Power and emissions: gas turbine or grid electric drives; flaring and CO2.",
    )
    for i, k in enumerate(keys):
        o.append(t(10, y0 + 100 + i * 20, k, "c-ink", extra=' font-size="12.5"'))
    o.append("</svg>")
    return "\n".join(o)


# ---------------------------------------------------------------------------
# Blocks
# ---------------------------------------------------------------------------

R12 = '<a href="#ref-12">[12]</a>'
PUBLISHED = {  # factor -> published comparison, OIES NG 137 (2018), ref 12
    "brownfield": f"0.67 (USD 700 against 1,050 per tpa, US) {R12}",
    "floating": f"0.57 to 1.9 (USD 600 to 2,000 per tpa by design) {R12}",
    "integrated_upstream": "scope-dependent; not given as one factor",
    "scope_unknown": "not applicable",
    "australia": f"1.34 to 1.72, plant only (Queensland, NW Australia) {R12}",
    "other_region": f"1.25 to 1.29, plant only (Yamal, PNG) {R12}",
    "log_capacity": f"total cost to the power 0.7, a generic rule said not to apply to standard trains {R12}",
}


# ---------------------------------------------------------------------------
# Operating cost and exports (Sections 6 and 7)
# ---------------------------------------------------------------------------

R = lambda n: f'<a href="#ref-{n}">[{n}]</a>'  # noqa: E731


def _obs(trade: dict, series: str, scope: str, period: str) -> float:
    for r in trade["observations"]:
        if r["SERIES"] == series and r["SCOPE"] == scope and r["PERIOD"] == period:
            return float(r["VALUE"])
    raise KeyError((series, scope, period))


def opex_rows(econ: dict, trade: dict) -> list[dict]:
    """Rows of Figure 10, each a value or a range in USD per MMBtu."""
    o = econ["operating_cost"]
    hh = econ["inputs"]["prices"]["henry_hub_usd_per_mmbtu"]["value"]
    vg = _obs(trade, "om_expense", "Venture Global", "2025") / _obs(trade, "lng_exported", "Venture Global", "2025")
    ch24 = _obs(trade, "om_expense", "Cheniere", "2024") / _obs(trade, "lng_loaded", "Cheniere", "2024")
    return [
        {"label": "Fuel and shrink", "note": f"{o['fuel_share_of_feed']:.0%} of feed gas at Henry Hub USD {num(hh, 2)}", "kind": "fuel", "lo": 0.0, "hi": o["fuel_usd_per_mmbtu"]},
        {"label": "Operations and maintenance", "note": "Cheniere 2025, all its plants", "kind": "om", "lo": 0.0, "hi": o["fixed_usd_per_mmbtu"]},
        {"label": "Operating cost, gas excluded", "note": "sum of the two above", "kind": "total", "lo": 0.0, "hi": o["total_usd_per_mmbtu"], "split": o["fuel_usd_per_mmbtu"]},
        {"label": "Check: Cheniere O&M 2024", "note": "same basis, a year earlier", "kind": "om", "lo": 0.0, "hi": ch24},
        {"label": "Check: Venture Global O&M 2025", "note": "Calcasieu Pass and Plaquemines", "kind": "om", "lo": 0.0, "hi": vg},
        {"label": "Fixed fee in US contracts", "note": "Sabine Pass SPAs; pays for the plant", "kind": "range", "lo": _obs(trade, "fixed_fee", "Sabine Pass lowest", "2014"), "hi": _obs(trade, "fixed_fee", "Sabine Pass highest", "2014")},
        {"label": "Levelised cost with capital", "note": "North America, operating plants (GECF)", "kind": "ref", "lo": 0.0, "hi": _obs(trade, "levelised_liquefaction_cost", "North America operating", "2026")},
    ]


def opex_chart(econ: dict, trade: dict) -> str:
    rows = opex_rows(econ, trade)
    x0, x1, vmax = 300.0, 720.0, 3.5
    X = lambda v: x0 + v / vmax * (x1 - x0)  # noqa: E731
    rh, top = 40, 40
    H = top + rh * len(rows) + 50
    desc = "; ".join(
        f"{r['label']}: " + (f"{num(r['lo'], 2)} to {num(r['hi'], 2)}" if r["kind"] == "range" else num(r["hi"], 2)) for r in rows
    )
    out = [
        f'<svg class="chart" viewBox="0 0 760 {H}" role="img" aria-labelledby="fo-t fo-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        '<title id="fo-t">Figure 10. Operating cost of a US Gulf Coast terminal per MMBtu of LNG, set against the fee that pays for the plant</title>',
        f'<desc id="fo-d">Horizontal bars in US dollars per MMBtu. {escape(desc)}.</desc>',
        f'<rect class="c-bg" width="760" height="{H}"/>',
    ]
    v = 0.0
    while v <= vmax + 1e-9:
        out.append(f'<line class="c-grid" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{top - 6}" y2="{top + rh * len(rows)}"/>')
        out.append(t(X(v), top + rh * len(rows) + 18, num(v, 1), "c-mut", "middle"))
        v += 0.5
    out.append(t((x0 + x1) / 2, top + rh * len(rows) + 40, "USD per MMBtu of LNG loaded", "c-ink", "middle"))
    out.append(t(x0, 22, "Operating cost (gas excluded)", "c-ink", extra=' font-weight="600"'))
    out.append(f'<rect class="t-lo" x="{x0 + 200}" y="12" width="14" height="12" rx="2"/>')
    out.append(t(x0 + 220, 22, "fuel", "c-ink"))
    out.append(f'<rect class="b-bar" x="{x0 + 260}" y="12" width="14" height="12" rx="2"/>')
    out.append(t(x0 + 280, 22, "O&M", "c-ink"))
    out.append(f'<rect class="t-hi" x="{x0 + 330}" y="12" width="14" height="12" rx="2"/>')
    out.append(t(x0 + 350, 22, "capital", "c-ink"))
    for i, r in enumerate(rows):
        y = top + i * rh
        out.append(t(288, y + 15, r["label"], "c-ink", "end", ' font-weight="600"' if r["kind"] == "total" else ""))
        out.append(t(288, y + 30, r["note"], "c-mut", "end", ' font-size="11"'))
        title = f"{r['label']}: " + (f"USD {num(r['lo'], 2)} to {num(r['hi'], 2)}" if r["kind"] == "range" else f"USD {num(r['hi'], 2)}") + " per MMBtu"
        out.append(f'<g class="pt"><title>{escape(title)}</title>')
        if r["kind"] == "total":
            out.append(f'<rect class="t-lo" x="{x0:.1f}" y="{y + 6}" width="{X(r["split"]) - x0:.1f}" height="20" rx="2"/>')
            out.append(f'<rect class="b-bar" x="{X(r["split"]):.1f}" y="{y + 6}" width="{X(r["hi"]) - X(r["split"]):.1f}" height="20" rx="2"/>')
        elif r["kind"] == "range":
            out.append(f'<rect class="t-hi" x="{X(r["lo"]):.1f}" y="{y + 6}" width="{X(r["hi"]) - X(r["lo"]):.1f}" height="20" rx="2"/>')
        else:
            cls = {"fuel": "t-lo", "om": "b-bar", "ref": "t-hi"}[r["kind"]]
            out.append(f'<rect class="{cls}" x="{x0:.1f}" y="{y + 6}" width="{X(r["hi"]) - x0:.1f}" height="20" rx="2"/>')
        out.append("</g>")
        label = f"{num(r['lo'], 2)} to {num(r['hi'], 2)}" if r["kind"] == "range" else num(r["hi"], 2)
        out.append(t(X(r["hi"]) + 6, y + 21, label, "c-ink"))
    out.append("</svg>")
    return "\n".join(out)


def exports_chart(trade: dict) -> str:
    hist = trade["us_exports_bcfd"]
    fc = trade["us_exports_forecast_bcfd"]
    years = sorted(hist) + sorted(fc)
    x0, x1, y0, y1, vmax = 60.0, 740.0, 300.0, 50.0, 20.0
    bw = (x1 - x0) / len(years)
    Y = lambda v: y0 - v / vmax * (y0 - y1)  # noqa: E731
    desc = "; ".join(f"{y}: {num(hist[y], 1)}" for y in sorted(hist)) + "; forecast " + "; ".join(f"{y}: {num(fc[y], 1)}" for y in sorted(fc))
    out = [
        '<svg class="chart" viewBox="0 0 760 360" role="img" aria-labelledby="fe-t fe-d" xmlns="http://www.w3.org/2000/svg" ' + FONT + ">",
        "<title id=\"fe-t\">Figure 11. US LNG exports by year, with EIA's forecast for 2026 and 2027</title>",
        f'<desc id="fe-d">Column chart of US LNG exports in billion cubic feet per day. {escape(desc)}.</desc>',
        '<rect class="c-bg" width="760" height="360"/>',
    ]
    for v in range(0, int(vmax) + 1, 5):
        out.append(f'<line class="c-grid" x1="{x0}" x2="{x1}" y1="{Y(v):.1f}" y2="{Y(v):.1f}"/>')
        out.append(t(x0 - 8, Y(v) + 4, str(v), "c-mut", "end"))
    out.append(t(12, 30, "Bcf/d", "c-mut"))
    for i, y in enumerate(years):
        x = x0 + i * bw + bw * 0.15
        w = bw * 0.7
        v = hist.get(y, fc.get(y))
        cls = "bb-op" if y in hist else "bb-pre"
        kind = "actual" if y in hist else "EIA forecast"
        out.append(f'<g class="pt"><title>{y}: {num(v, 1)} Bcf/d ({kind})</title><rect class="{cls}" x="{x:.1f}" y="{Y(v):.1f}" width="{w:.1f}" height="{y0 - Y(v):.1f}"/></g>')
        out.append(t(x + w / 2, Y(v) - 6, num(v, 1), "c-ink", "middle", ' font-size="12"'))
        out.append(t(x + w / 2, y0 + 18, y, "c-mut", "middle", ' font-size="12"'))
    out.append(f'<line class="c-base" x1="{x0}" x2="{x1}" y1="{y0}" y2="{y0}"/>')
    out.append(f'<rect class="bb-op" x="{x0 + 10}" y="40" width="14" height="12"/>')
    out.append(t(x0 + 30, 51, "actual, EIA annual series", "c-ink"))
    out.append(f'<rect class="bb-pre" x="{x0 + 220}" y="40" width="14" height="12"/>')
    out.append(t(x0 + 240, 51, "EIA forecast, December 2026", "c-ink"))
    out.append(t(x0, 344, f"In 2025, {num(hist['2025'], 1)} Bcf/d was {num(trade['exporters_mt']['2025']['United States'], 1)} million tonnes of LNG (IGU).", "c-mut", extra=' font-size="12"'))
    out.append("</svg>")
    return "\n".join(out)


REGIONS = ("Europe", "Asia", "Middle East and Africa", "Americas")


def destinations_chart(trade: dict) -> str:
    shares = trade["region_share_pct"]
    periods = sorted(shares)
    x0, x1 = 90.0, 740.0
    classes = ("bb-op", "bb-fid", "stk-a", "stk-b")
    desc = " ".join(f"{p}: " + ", ".join(f"{r} {num(shares[p][r], 0)}%" for r in REGIONS) + "." for p in periods)
    top5 = sorted(trade["destinations_mmcf"]["2025"].items(), key=lambda kv: -kv[1])[:6]
    desc += " Largest buyers in 2025, Bcf/d: " + ", ".join(f"{c} {num(v / 1e3 / 365, 1)}" for c, v in top5) + "."
    out = [
        '<svg class="chart" viewBox="0 0 760 330" role="img" aria-labelledby="fd-t fd-d" xmlns="http://www.w3.org/2000/svg" ' + FONT + ">",
        "<title id=\"fd-t\">Figure 12. Where US LNG went: share of exports by region, 2024 and 2025, and the largest buyers in 2025</title>",
        f'<desc id="fd-d">Stacked bars of US LNG exports by destination region. {escape(desc)}</desc>',
        '<rect class="c-bg" width="760" height="330"/>',
    ]
    for i, p in enumerate(periods):
        y = 40 + i * 56
        out.append(t(x0 - 10, y + 22, p, "c-ink", "end", ' font-weight="600"'))
        x = x0
        for r, cls in zip(REGIONS, classes):
            w = shares[p][r] / 100 * (x1 - x0)
            out.append(f'<g class="pt"><title>{p}, {r}: {num(shares[p][r], 1)}%</title><rect class="{cls}" x="{x:.1f}" y="{y}" width="{w:.1f}" height="32"/></g>')
            if w > 90:
                out.append(t(x + 6, y + 21, f"{r.split(' ')[0]} {num(shares[p][r], 0)}%", "c-ink", extra=' font-size="12"'))
            x += w
    lx = x0
    for r, cls in zip(REGIONS, classes):
        out.append(f'<rect class="{cls}" x="{lx:.1f}" y="160" width="14" height="12"/>')
        out.append(t(lx + 20, 171, r, "c-ink", extra=' font-size="12"'))
        lx += 40 + len(r) * 7
    out.append(t(x0, 204, "Largest buyers of US LNG in 2025 (Bcf/d)", "c-ink", extra=' font-weight="600"'))
    vmax = top5[0][1] / 1e3 / 365
    for i, (c, v) in enumerate(top5):
        col, rr = i % 3, i // 3
        bx, by = x0 + col * 220, 222 + rr * 44
        b = v / 1e3 / 365
        out.append(t(bx, by + 12, c, "c-ink", extra=' font-size="12"'))
        out.append(f'<g class="pt"><title>{escape(c)}: {num(b, 2)} Bcf/d in 2025</title><rect class="b-track" x="{bx}" y="{by + 18}" width="150" height="9" rx="2"/><rect class="b-bar" x="{bx}" y="{by + 18}" width="{150 * b / vmax:.1f}" height="9" rx="2"/></g>')
        out.append(t(bx + 158, by + 27, num(b, 2), "c-ink", extra=' font-size="12"'))
    out.append("</svg>")
    return "\n".join(out)


def route_label(name: str) -> str:
    return name.replace("US Gulf to ", "")


def delivered_chart(econ: dict) -> str:
    routes = econ["routes"]
    hh = econ["inputs"]["prices"]
    gas = hh["hh_multiplier"]["value"] * hh["henry_hub_usd_per_mmbtu"]["value"]
    fee = hh["fixed_fee_usd_per_mmbtu"]["value"]
    x0, x1, vmax = 250.0, 720.0, 14.0
    X = lambda v: x0 + v / vmax * (x1 - x0)  # noqa: E731
    rh, top = 58, 50
    H = top + rh * len(routes) + 56
    desc = "; ".join(
        f"{route_label(r['route'])}: gas {num(gas, 2)}, fee {num(fee, 2)}, shipping {num(r['shipping_usd_per_mmbtu'], 2)}, delivered {num(r['delivered_cost_usd_per_mmbtu'], 2)} against a price of {num(r['destination_price_usd_per_mmbtu'], 2)}"
        for r in routes
    )
    out = [
        f'<svg class="chart" viewBox="0 0 760 {H}" role="img" aria-labelledby="fc-t fc-d" xmlns="http://www.w3.org/2000/svg" {FONT}>',
        "<title id=\"fc-t\">Figure 13. From Henry Hub to the buyer: what a US cargo costs to deliver and what it sold for, 2025 prices</title>",
        f'<desc id="fc-d">Stacked bars in US dollars per MMBtu delivered. {escape(desc)}.</desc>',
        f'<rect class="c-bg" width="760" height="{H}"/>',
    ]
    for v in range(0, int(vmax) + 1, 2):
        out.append(f'<line class="c-grid" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{top - 6}" y2="{top + rh * len(routes)}"/>')
        out.append(t(X(v), top + rh * len(routes) + 18, str(v), "c-mut", "middle"))
    out.append(t((x0 + x1) / 2, top + rh * len(routes) + 42, "USD per MMBtu delivered", "c-ink", "middle"))
    lx = 40.0
    for cls, lab in (("stk-b", "gas, 115% of Henry Hub"), ("b-bar", "fixed fee"), ("t-hi", "shipping and boil-off")):
        out.append(f'<rect class="{cls}" x="{lx:.0f}" y="14" width="14" height="12" rx="2"/>')
        out.append(t(lx + 20, 25, lab, "c-ink", extra=' font-size="12"'))
        lx += 40 + len(lab) * 6.5
    out.append(f'<line class="q50" x1="{lx:.0f}" x2="{lx:.0f}" y1="10" y2="28"/>')
    out.append(t(lx + 6, 25, "price at destination", "c-ink", extra=' font-size="12"'))
    for i, r in enumerate(routes):
        y = top + i * rh
        out.append(t(238, y + 18, route_label(r["route"]), "c-ink", "end"))
        days = r.get("one_way_days")
        out.append(t(238, y + 33, f"margin USD {num(r['margin_usd_per_mmbtu'], 2)}", "c-mut", "end", ' font-size="11"'))
        segs = ((0, gas, "stk-b", "gas"), (gas, gas + fee, "b-bar", "fixed fee"), (gas + fee, r["delivered_cost_usd_per_mmbtu"], "t-hi", "shipping"))
        for a, b, cls, lab in segs:
            out.append(f'<g class="pt"><title>{escape(route_label(r["route"]))}, {lab}: USD {num(b - a, 2)}</title><rect class="{cls}" x="{X(a):.1f}" y="{y + 4}" width="{X(b) - X(a):.1f}" height="26"/></g>')
        out.append(t(X(r["delivered_cost_usd_per_mmbtu"]) + 4, y + 22, num(r["delivered_cost_usd_per_mmbtu"], 2), "c-ink", extra=' font-size="12"'))
        px = X(r["destination_price_usd_per_mmbtu"])
        out.append(f'<line class="q50" x1="{px:.1f}" x2="{px:.1f}" y1="{y}" y2="{y + 34}"/>')
        out.append(t(px + 4, y + 46, f"{'JKM' if 'Japan' in r['route'] else 'TTF'} {num(r['destination_price_usd_per_mmbtu'], 2)}", "c-ink", extra=' font-size="12"'))
    out.append("</svg>")
    return "\n".join(out)


def payback_chart(econ: dict) -> str:
    cases = econ["payback"]
    capex = cases[0]["capex_usd"] / 1e9
    years = len(cases[0]["cumulative_cash_usd_bn"]) - 1
    x0, x1, y0, y1 = 70.0, 640.0, 300.0, 40.0
    vmin, vmax = -math.ceil(capex / 4) * 4, 16.0
    X = lambda v: x0 + v / years * (x1 - x0)  # noqa: E731
    Y = lambda v: y0 - (v - vmin) / (vmax - vmin) * (y0 - y1)  # noqa: E731
    desc = "; ".join(f"fee USD {num(c['fee_usd_per_mmbtu'], 2)}: pays back in {num(c['simple_years'], 1)} years" for c in cases)
    out = [
        '<svg class="chart" viewBox="0 0 760 350" role="img" aria-labelledby="fp-t fp-d" xmlns="http://www.w3.org/2000/svg" ' + FONT + ">",
        "<title id=\"fp-t\">Figure 14. How many years of exports pay back the build: cumulative cash to the plant owner from the fixed fee</title>",
        f'<desc id="fp-d">Line chart, cumulative cash in 2026 US dollars, billions, against years of operation, starting at minus {num(capex, 1)} billion. Not discounted. {escape(desc)}.</desc>',
        '<rect class="c-bg" width="760" height="350"/>',
    ]
    v = vmin
    while v <= vmax + 1e-9:
        out.append(f'<line class="{"c-base" if v == 0 else "c-grid"}" x1="{x0}" x2="{x1}" y1="{Y(v):.1f}" y2="{Y(v):.1f}"/>')
        out.append(t(x0 - 8, Y(v) + 4, num(v, 0), "c-mut", "end"))
        v += 4
    for yr in range(0, years + 1, 5):
        out.append(t(X(yr), y0 + 18, str(yr), "c-mut", "middle"))
    out.append(t((x0 + x1) / 2, y0 + 40, "Years of exports after start-up", "c-ink", "middle"))
    out.append(t(12, 26, "Cumulative cash, 2026 USD billion (not discounted)", "c-mut"))
    classes = ("l-ot", "l-us", "l-au")
    for c, cls in zip(cases, classes):
        pts = " ".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in enumerate(c["cumulative_cash_usd_bn"]))
        out.append(f'<g class="pt"><title>Fee USD {num(c["fee_usd_per_mmbtu"], 2)} per MMBtu: pays back in {num(c["simple_years"], 1)} years</title><polyline fill="none" class="{cls}" stroke-width="3" points="{pts}"/></g>')
        end = c["cumulative_cash_usd_bn"][-1]
        out.append(t(x1 + 8, Y(end) + 4, f"USD {num(c['fee_usd_per_mmbtu'], 2)} fee", "c-ink", extra=' font-size="12"'))
        sx = X(c["simple_years"])
        out.append(f'<circle class="bb-dot" cx="{sx:.1f}" cy="{Y(0):.1f}" r="4"/>')
        out.append(t(sx, Y(0) - 10 - 14 * classes.index(cls), f"{num(c['simple_years'], 1)} y", "c-ink", "middle", ' font-size="12"'))
    out.append(t(X(years * 0.55), Y(vmin) - 8, f"Lines start at minus the build cost, USD {num(capex, 1)} bn", "c-mut", extra=' font-size="12"'))
    out.append("</svg>")
    return "\n".join(out)


def export_blocks(econ: dict, trade: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    o = econ["operating_cost"]
    out["fig-opex"] = figure(
        10, opex_chart(econ, trade),
        "Operating cost of a US Gulf Coast terminal per MMBtu of LNG, set against the fee that pays for the plant",
        "Operating cost excludes the gas itself. Fuel and shrink: EIA's estimate that about 14% of feed gas is used in liquefaction "
        f"{R(131)}, valued at the 2025 Henry Hub average {R(125)}. Operations and maintenance: operating and maintenance expense divided by LNG loaded, "
        f"from Cheniere's 2025 annual report {R(128)} and Venture Global's 2025 results {R(130)}; Cheniere's figure covers all its plants, its regas terminal and pipelines. "
        f"Fixed fees: the Sabine Pass sale and purchase agreements {R(129)}. Levelised cost: GECF's capacity-weighted median for operating North American plants, which includes the return on capital {R(132)}. "
        f"Calculation: digitalmodel export economics {R(101)}.",
    )
    out["fig-exports"] = figure(
        11, exports_chart(trade),
        "US LNG exports by year, with EIA's forecast for 2026 and 2027",
        f"Annual exports from EIA's series in million cubic feet, divided by the days in each year {R(117)}; 2025 matches EIA's stated 15.1 Bcf/d {R(118)}. "
        f"Forecasts: EIA Short-Term Energy Outlook, December 2026 {R(119)}. Conversion to tonnes uses IGU's factors {R(121)}.",
    )
    out["fig-destinations"] = figure(
        12, destinations_chart(trade),
        "Where US LNG went: share of exports by region, 2024 and 2025, and the largest buyers in 2025",
        "Smaller shares, 2024 then 2025: " + "; ".join(f"{r} {num(trade['region_share_pct']['2024'][r], 1)}% and {num(trade['region_share_pct']['2025'][r], 1)}%" for r in REGIONS[2:]) + ". "
        f"Shares are this article's sums of EIA's exports by destination country, grouped by region {R(123)}; EIA states Europe took 68% from January to November 2025 {R(124)}. "
        f"Buyers' volumes are EIA's 2025 totals in million cubic feet divided by 365 {R(123)}.",
    )
    route_rows = []
    for r in econ["routes"]:
        days = next(x for x in econ["inputs"]["routes"] if x["name"] == r["route"])["one_way_days"]["value"]
        assumed = "Assumption" in next(x for x in econ["inputs"]["routes"] if x["name"] == r["route"])["one_way_days"]["source"]
        route_rows.append(row([
            escape(route_label(r["route"])),
            f"{num(days, 0)}{' (assumed)' if assumed else ''}",
            num(r["shipping_usd_per_mmbtu"], 2),
            num(r["delivered_cost_usd_per_mmbtu"], 2),
            num(r["destination_price_usd_per_mmbtu"], 2),
            num(r["margin_usd_per_mmbtu"], 2),
            num(r["destination_value_usd"] / 1e6, 0),
        ], left={0}, header_first=True))
    s = econ["sales"]
    ship = econ["inputs"]["ship"]
    out["tbl-cargo"] = html_table(
        "table-9",
        f"Table 9. What one US cargo is worth: a {num(ship['cargo_m3']['value'], 0)} m³ carrier of about {num(econ['cargo_loaded_mmbtu'] / 1e6, 2)} million MMBtu, at 2025 prices",
        ["Route", "Days one way", "Shipping, USD/MMBtu", "Delivered cost, USD/MMBtu", "Price at destination, USD/MMBtu", "Margin, USD/MMBtu", "Cargo value at destination, USD million"],
        route_rows,
        f"At the terminal gate the same cargo is worth about USD {num(s['cargo_fob_value_usd'] / 1e6, 0)} million: USD {num(s['fob_usd_per_mmbtu'], 2)} per MMBtu, which is 115% of the 2025 Henry Hub average plus a USD {num(econ['inputs']['prices']['fixed_fee_usd_per_mmbtu']['value'], 2)} fixed fee {R(121)}, {R(125)}, {R(128)}. "
        f"Cargo energy: 174,000 m³ at 52 MMBtu per tonne and 2.222 m³ per tonne of LNG {R(121)}, full ship, so an upper bound. Shipping: charter at USD {num(ship['charter_usd_per_day']['value'], 0)} a day for the round trip, the level two-stroke carriers earned in late 2025 {R(121)}, "
        f"boil-off of 0.1% of the cargo a day on the laden leg {R(121)}, and USD 0.7 million for a Panama round trip {R(133)}. Voyage days to Japan are IGU's {R(121)}. "
        f"No public voyage time from the Gulf Coast to northwest Europe was found, so 12 days is this article's assumption. Prices: JKM {R(121)} and TTF {R(127)}, 2025 averages. JKM is a delivered-ex-ship price; TTF is a hub price, so the Europe margin also has to cover regasification, which is not deducted. Calculation: {R(101)}.",
        left={0},
    )
    out["fig-delivered"] = figure(
        13, delivered_chart(econ),
        "From Henry Hub to the buyer: what a US cargo costs to deliver and what it sold for, 2025 prices",
        f"Each bar is one cargo on one route, in the cost stack of a US sale and purchase agreement: 115% of Henry Hub for the gas and fuel {R(128)}, a fixed fee {R(121)}, then shipping and boil-off (Table 9). The black line is the 2025 average price at the destination {R(121)}, {R(127)}. "
        f"Margins are before regasification for Europe and before any trading cost. Calculation: {R(101)}.",
    )
    b = econ["breakeven"]
    pay_rows = []
    for c in econ["payback"]:
        if c["annual_cash_usd"] <= c["capex_usd"] * b["discount_rate"]:
            disc = "never at this cash flow"
        elif c["discounted_years"] is None:
            disc = "not within 60 years"
        else:
            disc = f"{num(c['discounted_years'], 0)} years"
        pay_rows.append(row([
            f"USD {num(c['fee_usd_per_mmbtu'], 2)} ({escape(c['label'])})",
            num(c["fee_revenue_usd_per_year"] / 1e9, 2),
            num(c["fixed_opex_usd_per_year"] / 1e9, 2),
            num(c["annual_cash_usd"] / 1e9, 2),
            num(c["simple_years"], 1),
            disc,
        ], left={0}, header_first=True))
    out["tbl-payback"] = html_table(
        "table-10",
        f"Table 10. Payback of a typical USD {num(econ['inputs']['plant']['capex_usd']['value'] / 1e9, 1)} billion, 10 mtpa terminal on its fixed fee",
        ["Fixed fee per MMBtu", "Fee revenue, USD bn a year", "O&M, USD bn a year", "Cash to the owner, USD bn a year", "Simple payback, years", f"Payback at {b['discount_rate']:.0%} a year"],
        pay_rows,
        f"Build cost: the cost tool's median for a 10 mtpa North American plant in 2026 dollars (Table 8). Fee revenue: {num(econ['inputs']['plant']['contracted_share']['value'] * 100, 0)}% of nameplate output under contract {R(128)}, at {num(econ['annual_mmbtu'] / 1e6, 0)} million MMBtu a year. "
        f"O&M: USD {num(o['fixed_usd_per_mmbtu'], 2)} per MMBtu on all output {R(128)}. Payback assumes full recovery of gas and fuel costs. It excludes the fuel shortfall in Section C1. "
        f"No tax, no financing, no time to build, and no income from uncontracted cargoes. The {b['discount_rate']:.0%} discount rate is this article's assumption, not a cited figure. "
        f"Fee that repays the build over a {b['contract_years']}-year contract: USD {num(b['simple_fee_usd_per_mmbtu'], 2)} undiscounted, USD {num(b['discounted_fee_usd_per_mmbtu'], 2)} at {b['discount_rate']:.0%}. Calculation: {R(101)}.",
        left={0},
    )
    out["fig-payback"] = figure(
        14, payback_chart(econ),
        "How many years of exports pay back the build: cumulative cash to the plant owner from the fixed fee",
        f"Each line starts at the build cost at start-up and adds the yearly cash in Table 10. Fees are the lowest and highest Sabine Pass fees {R(129)} and IGU's assumed fee {R(121)}. Not discounted; discounted values are in Table 10. Calculation: {R(101)}.",
    )
    return out


def figure(n: int, svg: str, title: str, caption: str) -> str:
    return (
        f'<figure id="figure-{n}">\n<div class="fig-scroll">{svg}</div>\n'
        f'<figcaption><p class="fig-title">Figure {n}. {title}</p>\n{caption}</figcaption>\n</figure>'
    )


def _cap(rows) -> float:
    return sum(float(r["CAPACITY_MTPA"]) for r in rows)


def _map_desc(layers, which) -> str:
    parts = []
    for k in which:
        pts = sorted((p for p in layers if p["LAYER"] == k), key=lambda p: -float(p["CAPACITY_MTPA"]))
        top = ", ".join(f"{p['NAME']} {mtpa(float(p['CAPACITY_MTPA']))}" for p in pts[:5])
        parts.append(f"{LAYER_LABEL[k]}: {len(pts)} entries, {mtpa(round(_cap(pts), 1))} mtpa in total; largest: {top}.")
    return "World map with one bubble per capacity entry, bubble area proportional to nameplate capacity in million tonnes per annum, and an enlarged panel of the US Gulf Coast. " + " ".join(parts) + " Table 3 gives totals by region and Table 4 lists every sanctioned and pre-FID project."


# NextDecade Q3 2023 Form 10-Q [11], Phase 1 at FID, USD million.
# https://www.sec.gov/Archives/edgar/data/1612720/000143774923031608/next20230930_10q.htm
RIO_FINANCING_COST_MM = 3100


def rio_cost_table(rio: dict) -> str:
    """NextDecade's FID breakdown [11], divided by the owner's capital estimate."""
    total = float(rio["FID_COST_USD_MM"])
    capacity = float(rio["CAPACITY_MTPA"])
    items = (
        ("EPC contracts (Bechtel, lump sum)", 12000),
        ("Owner's costs and contingency", 2300),
        ("Interest and financing costs during construction", RIO_FINANCING_COST_MM),
        ("Dredging, conservation and utilities", 600),
    )
    if sum(cost for _, cost in items) != total:
        raise ValueError("Rio Grande Phase 1 cost breakdown differs from the capital estimate")
    body = [
        row([name, f"about {num(cost / 1000)}", f"{cost / total:.0%}", num(cost / capacity, 0)])
        for name, cost in items
    ]
    body.append(f'<tr><th scope="row">Total capital cost</th><th>{num(total / 1000)}</th><th>100%</th><th>{num(total / capacity, 0)}</th></tr>')
    return html_table(
        "table-1", "Table 1. Rio Grande LNG Phase 1: estimated capital cost at FID, July 2023",
        ["Item", "USD billion", "Share", f"USD per tpa ({capacity:g} mtpa)"], body,
        f"NextDecade lists the four costs at FID in its third-quarter 2023 Form 10-Q {R(11)}. "
        "The annual report confirms the total in nominal 2023 USD, including financing and spending before FID. "
        "The USD 18.4 billion raised at financial close was the financing package. "
        f"NextDecade still estimated capital cost at USD {num(float(rio['LATEST_COST_USD_MM']) / 1000)} billion in September 2026 {R(108)}.",
    )


def cost_values(ref, points, model, econ) -> dict[str, str]:
    """Values repeated in the prose and Table A2, marked with inline lng comments."""
    ty, fit = model["typical"], model["model"]
    nominal = math.exp(model["model_nominal"]["coefficients"]["intercept"])
    factors = {f["factor"]: f["multiplier"] for f in model["factors"]}
    recent = costs.recent_us(points)
    rates = {p.name: costs.label(p.fid) for p in points}
    pay = {p["fee_usd_per_mmbtu"]: p for p in econ["payback"]}
    rio = float(ref["rio_grande_lng_p1"]["FID_COST_USD_MM"])
    cw = ref["commonwealth_lng"]
    corpus = ref["corpus_christi_stage3"]
    calcasieu = ref["calcasieu_pass"]
    capex = econ["inputs"]["plant"]["capex_usd"]["value"]
    p50 = model["overrun"]["north_america"]["quantiles"]["P50"] / 100
    result = {
        "us": costs.label(round(v, -1) for v in costs.bounds(recent)),
        "us-exact": costs.label(costs.bounds(recent)),
        "us-count": str(len(recent)),
        "golden": rates["Golden Pass"],
        "corpus": rates["Corpus Christi Stage 3"],
        "rio": rates["Rio Grande Phase 1"],
        "corpus-growth": num(float(corpus["COST_GROWTH_PCT"])) + "%",
        "corpus-price": num(float(corpus["LATEST_COST_USD_MM"]), 3),
        "rio-bn": num(rio / 1000),
        "rio-finance": f"{RIO_FINANCING_COST_MM / rio:.0%}",
        "commonwealth": num(float(cw["FID_COST_USD_MM"]) / float(cw["CAPACITY_MTPA"]), 0),
        "calcasieu": num(float(calcasieu["LATEST_COST_USD_MM"]) / float(calcasieu["CAPACITY_MTPA"]), 0),
        "n": str(fit["n"]),
        "median": num(ty["total_usd_bn"]),
        "low": num(ty["low_usd_bn"]),
        "high": num(ty["high_usd_bn"]),
        "unit": num(ty["usd_per_tpa"], 0),
        "approx": num(round(ty["usd_per_tpa"], -1), 0),
        "nominal": num(nominal, 0),
        "escalation": f"{ty['usd_per_tpa'] / nominal - 1:.0%}",
        "exponent": num(fit["scale_exponent"], 2),
        "scale": f"{1 - factors['log_capacity']:.0%}",
        "brownfield": f"{1 - factors['brownfield']:.0%}",
        "australia": num(factors["australia"] * factors["integrated_upstream"]),
        "other": num(factors["other_region"] * factors["integrated_upstream"]),
        "fee": num(econ["breakeven"]["discounted_fee_usd_per_mmbtu"], 2),
        "slow": num(pay[2.25]["simple_years"]),
        "base": num(pay[2.75]["simple_years"]),
        "fast": num(pay[3.00]["simple_years"]),
        "base-years": num(pay[2.75]["simple_years"], 0),
        "slow-years": num(pay[2.25]["simple_years"], 0),
        "fast-years": num(pay[3.00]["simple_years"], 0),
        "sales-years": num(econ["sales"]["capex_over_annual_sales_years"]),
        "cash-threshold": num(capex * econ["breakeven"]["discount_rate"] / 1e9, 2),
        "cash-high": num(pay[3.00]["annual_cash_usd"] / 1e6),
        "growth-bn": num(capex * p50 / 1e9, 2),
        "growth-years": num(pay[2.75]["simple_years"] * p50),
        "na-count": str(model["overrun"]["north_america"]["n"]),
        "na-p80": num(model["overrun"]["north_america"]["quantiles"]["P80"], 0) + "%",
    }
    for point in points:
        if point.latest:
            result[point.name.lower().replace(" ", "-") + "-latest"] = costs.label(point.latest)
    for region in ("north_america", "all"):
        for q in ("P50", "P80"):
            result[f"{region}-{q}"] = num(model["at_completion"][region]["outcomes_usd_bn"][q])
    return result


def blocks() -> tuple[dict[str, str], dict[str, str]]:
    layers = read_csv("lng_map_layers.csv")
    ref = read_csv("lng_cost_reference_class.csv")
    model = json.loads((DATA / "lng_cost_model.json").read_text(encoding="utf-8"))
    train = json.loads((DATA / "lng_train_balance.json").read_text(encoding="utf-8"))
    status = {r["LNG_PROJECT_ID"]: r for r in read_csv("lng_post_fid_status.csv")}
    econ = json.loads((DATA / "lng_export_economics.json").read_text(encoding="utf-8"))
    trade = json.loads((DATA / "lng_trade.json").read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    projects = {r["LNG_PROJECT_ID"]: r for r in ref}
    points = costs.points(projects)
    values = cost_values(projects, points, model, econ)
    out["tbl-rio"] = rio_cost_table(projects["rio_grande_lng_p1"])
    out["fig-costs"] = costs.chart(points, FONT)
    all3 = ("operating", "post_fid", "pre_fid")
    totals = {k: _cap([p for p in layers if p["LAYER"] == k]) for k in all3}
    notes = {
        "operating": "Operating plants: IGU list of liquefaction plants at the end of 2024 <a href=\"#ref-4\">[4]</a>, less one shut and one idle plant, with 2025 and 2026 additions <a href=\"#ref-90\">[90]</a> and operator updates for Greater Tortue Ahmeyim <a href=\"#ref-137\">[137]</a> and Congo LNG <a href=\"#ref-138\">[138]</a>. ",
        "post_fid": "Sanctioned projects from the worldenergydata project table, statuses to 17 December 2026 <a href=\"#ref-90\">[90]</a>. ",
        "pre_fid": "Pre-FID projects from the worldenergydata project table and pre-FID list; capacities as stated by developers or regulators, some of them peak ratings <a href=\"#ref-90\">[90]</a>. ",
    }
    tail = (
        "Country labels sit on each country's largest bubble and give its total. Each bubble names its project when selected. "
        "Site coordinates are approximate; sources and licences per row are in the data tables <a href=\"#ref-90\">[90]</a>, <a href=\"#ref-115\">[115]</a>. "
        "Map outline: Natural Earth (public domain) <a href=\"#ref-102\">[102]</a>."
    )
    out["fig-overall"] = figure(
        3,
        bubble_map("f3", "Figure 3. LNG export capacity worldwide: operating, sanctioned and before FID", _map_desc(layers, all3), layers, all3, define_land=True, labels=12),
        "LNG export capacity worldwide: operating, sanctioned and before FID",
        "Filled blue bubbles are operating plants, orange bubbles with a centre dot are sanctioned projects not yet in full operation, "
        "and dashed green rings are projects in development without an FID. Partly operating projects appear at their full sanctioned capacity. "
        "Sources: IGU plant list <a href=\"#ref-4\">[4]</a> and the worldenergydata project tables, statuses to 17 December 2026 <a href=\"#ref-90\">[90]</a>, updated for Greater Tortue Ahmeyim <a href=\"#ref-137\">[137]</a> and Congo LNG <a href=\"#ref-138\">[138]</a>, with approximate site coordinates <a href=\"#ref-115\">[115]</a>; "
        "map outline from Natural Earth <a href=\"#ref-102\">[102]</a>. <a href=\"lng-series-appendix-b-projects-maps-and-limits.html\">Appendix B</a> maps each group alone and lists the projects.",
    )
    names = {"operating": (4, "Operating LNG export plants by capacity"),
             "post_fid": (5, "Sanctioned LNG export projects not yet in full operation"),
             "pre_fid": (6, "LNG export projects in development, before FID")}
    for k, (n, title) in names.items():
        key = {"operating": "fig-operating", "post_fid": "fig-postfid", "pre_fid": "fig-prefid"}[k]
        out[key] = figure(
            n,
            bubble_map(f"f{n}", f"Figure {n}. {title}", _map_desc(layers, (k,)), layers, (k,), define_land=k == "operating", labels=12),
            title,
            notes[k] + tail,
        )
    # Table 3: capacity by region and status
    groups = [g for g, _ in REGION_GROUPS]
    body = []
    for g in groups:
        vals = [_cap([p for p in layers if p["LAYER"] == k and region_group(p["COUNTRY"]) == g]) for k in all3]
        body.append(row([escape(g)] + [num(v) for v in vals], header_first=True))
    body.append(row(["Total"] + [num(totals[k]) for k in all3], header_first=True))
    out["tbl-regions"] = html_table(
        "table-3", "Table 3. Export capacity by region and status, million tonnes per annum",
        ["Region", "Operating", "Sanctioned, not yet in full operation", "Before FID"], body,
        "Sums of the bubbles in Figure 3. Partly operating projects count once, in the sanctioned column, at full capacity; their operating trains may also be in the operating column. Pre-FID capacities include peak ratings where that is all a developer states (Table 4).",
    )
    # Table 4: sanctioned and pre-FID list
    body = []
    for k, label in (("post_fid", "Sanctioned, not yet in full operation"), ("pre_fid", "Before FID, in development")):
        pts = [p for p in layers if p["LAYER"] == k]
        pts.sort(key=lambda p: (p["YEAR"] or "9999", -float(p["CAPACITY_MTPA"])))
        body.append(grp(f"{label}: {len(pts)} entries, {num(_cap(pts))} mtpa", 5))
        for p in pts:
            when = p["YEAR"] if k == "post_fid" else (p["TIMING"] or "not stated")
            timing = p["TIMING"] if k == "post_fid" else ""
            body.append(row([escape(p["NAME"]), escape(p["COUNTRY"]), mtpa(float(p["CAPACITY_MTPA"])), escape(when or "not stated"), escape(timing or ("" if k == "pre_fid" else "not stated"))], left={0, 1, 3, 4}))
    out["tbl-pipeline"] = html_table(
        "table-4", "Table 4. Sanctioned projects not yet in full operation, and projects before FID",
        ["Project", "Country", "mtpa", "FID year, or FID target", "First LNG (actual or expected)"], body,
        "The project lists start from the worldenergydata tables "
        '<a href="#ref-90">[90]</a>. Pre-FID capacities are as the developer or regulator states them; some are peak ratings or first phases, and two are derived (see the data file). '
        "Where only a status could be confirmed against its source, the data file marks the row as partly verified.",
        left={0, 1, 3, 4},
    )
    # Figure 7 and Table 6
    out["fig-growth"] = figure(
        7, growth_strip(model, ref),
        "Cost growth after FID on completed LNG projects, like for like",
        "Each dot is a completed project whose latest reported cost and FID budget are in the same currency and scope, or whose owner reported it on budget (0%). "
        "Solid line: median (P50); dashed line: 80th percentile (P80). " + growth_values(model, ref) +
        " Values from the worldenergydata project table <a href=\"#ref-90\">[90]</a>, computed by the cost tool <a href=\"#ref-101\">[101]</a>.",
    )
    ov = model["overrun"]
    body = []
    rows_ = [r for r in ref if r["STATUS"] in ("under_construction", "partially_operating", "sanctioned") and r["FID_COST_USD_MM"] and r["COST_SCOPE_CLASS"] != "epc_only"]
    rows_.sort(key=lambda r: (r["REGION"] != "north_america", r["FID_YEAR"], r["LNG_PROJECT"]))
    for r in rows_:
        fid = float(r["FID_COST_USD_MM"]) / 1000
        cls = ov["north_america"] if r["REGION"] == "north_america" else ov["outside_north_america"]
        st = status.get(r["LNG_PROJECT_ID"], {})
        body.append(row([
            escape(r["LNG_PROJECT"]), r["FID_YEAR"], num(fid),
            f"{num(fid * (1 + cls['quantiles']['P50'] / 100))} to {num(fid * (1 + cls['quantiles']['P80'] / 100))}",
            num(fid * (1 + ov["all"]["quantiles"]["P80"] / 100)),
            st.get("REPORTED", "no update found"),
        ], left={0, 5}))
    out["tbl-conditioned"] = html_table(
        "table-6", "Table 6. What past cost growth implies for projects under construction, nominal USD billion",
        ["Project", "FID", "Value at FID", "P50 to P80, matched region", "P80, all completed", "Reported since FID"], body,
        f"Matched region: North American projects use the {ov['north_america']['n']} completed North American projects (P50 {num(ov['north_america']['quantiles']['P50'], 0)}%, P80 {num(ov['north_america']['quantiles']['P80'], 0)}%); "
        f"others use the {ov['outside_north_america']['n']} completed projects elsewhere (P50 {num(ov['outside_north_america']['quantiles']['P50'], 0)}%, P80 {num(ov['outside_north_america']['quantiles']['P80'], 0)}%). "
        f"The combined P80 is {num(ov['all']['quantiles']['P80'], 0)}% across {ov['all']['n']} projects. Calculations use unrounded percentiles. "
        "The starting values differ in scope (Table 2). Commonwealth uses the owner’s stated value. "
        "Golden Pass uses the USD 10 bn announcement, giving 16% growth here and 25% against the USD 9.25 bn EPC price in Table 5. "
        "This table excludes projects with only an EPC price. The growth record includes two like-for-like EPC comparisons, Sabine Pass Train 6 and Corpus Christi Stage 3.",
        left={0, 5},
    )
    out["fig-facility"] = figure(
        8, facility(model, train),
        "A typical two-train Gulf Coast terminal: where the money goes and where the limits bite",
        f"Schematic, not to scale. The total is the cost tool's median for a 10 mtpa North American greenfield plant in 2026 dollars (<a href=\"#s5\">Section 5</a>), on the bases its reference projects reported, which for some include a feed pipeline or financing costs. "
        "It is split by the published average shares of plant-only cost by area <a href=\"#ref-3\">[3]</a>, so the split is approximate. Compression power, fuel, storage and cargoes come from the train energy balance "
        "<a href=\"#ref-101\">[101]</a> with cited inputs: 35 MW of shaft power per mtpa <a href=\"#ref-103\">[103]</a>, 41% gas turbine efficiency, two 160,000 m³ tanks and 173,000 m³ carriers <a href=\"#ref-12\">[12]</a>, "
        "and LNG at about 450 kg/m³ <a href=\"#ref-104\">[104]</a>; tank hours use gross tank volume. Driver fuel is only part of plant fuel use, which EIA puts at 7 to 15% of feed gas <a href=\"#ref-83\">[83]</a>.",
    )
    m = model["model"]
    body = []
    labels = {
        "brownfield": "Brownfield expansion", "floating": "Floating unit", "integrated_upstream": "Cost includes upstream",
        "scope_unknown": "Cost scope not stated", "australia": "Australia", "other_region": "Other regions",
        "log_capacity": "Scale: doubling capacity",
    }
    order = ("australia", "other_region", "log_capacity", "brownfield", "floating", "integrated_upstream", "scope_unknown")
    factors = {f["factor"]: f for f in model["factors"]}
    for k in order:
        f = factors[k]
        verdict = "yes" if f["range_excludes_one"] else "no"
        body.append(row([labels[k], f"{f['multiplier']:.2f}", f"{f['low']:.2f} to {f['high']:.2f}", str(f["projects"]), verdict, PUBLISHED[k]], left={0, 4, 5}, header_first=True))
    out["tbl-factors"] = html_table(
        "table-7", "Table 7. What drives the cost per tonne: multipliers fitted to the project list",
        ["Factor", "Multiplier", "80% range", "Projects", "Range excludes 1", "Published comparison"], body,
        f"Fitted by least squares on the log of cost per tpa in 2026 dollars, {m['n']} projects, R² {m['r_squared']:.2f}, residual standard deviation {m['residual_sd']:.2f} (a factor of about {math.exp(m['residual_sd']):.2f}). "
        f"Base: USD {num(m['base_usd_per_tpa'], 0)} per tpa for a 10 mtpa North American greenfield onshore plant. The scale row is the multiplier on cost per tpa when capacity doubles; total cost rises with capacity to the power {m['scale_exponent']:.2f}. "
        "Range excludes 1 is a two-sided test at the 20% level, not proof of an effect. Every Australian row reports cost including upstream wells and pipelines, and every other non-North American row reports it with upstream or with scope not stated, so the region multipliers cannot be separated from scope or from the 2009 to 2012 boom; Table 8 therefore quotes those regions on the basis they reported. "
        "One project carries the floating factor, so no floating result is drawn from it. Some rows are related phases of one site (for example Rio Grande Trains 4 and 5), so the fit overstates its own precision. "
        "The fit excludes financing packages. Plaquemines and CP2 have only combined estimates for both phases. "
        "Calcasieu Pass and Peru LNG have only later estimates. Corpus Christi Stage 3 has an EPC price only. Costs not in US dollars are left out rather than converted; excluded rows and reasons are in the tool output.",
        left={0, 4, 5},
    )
    body = []
    def est_row(e, label=None):
        return row([escape(label or e["spec"]["name"]), mtpa(e["spec"]["capacity_mtpa"]), f"{num(e['usd_per_tpa'], 0)} ({num(e['low_usd_per_tpa'], 0)} to {num(e['high_usd_per_tpa'], 0)})", f"{num(e['total_usd_bn'])} ({num(e['low_usd_bn'])} to {num(e['high_usd_bn'])})"], left={0}, header_first=True)
    body.append(est_row(model["typical"]))
    for v in model["variants"]:
        body.append(est_row(v))
    out["tbl-results"] = html_table(
        "table-8", "Table 8. Worked results from the cost tool, 2026 USD at sanction, median and 80% prediction range",
        ["Case", "mtpa", "USD per tpa", "USD billion"], body,
        "Produced by running the tool on the exported project list "
        '<a href="#ref-101">[101]</a>. The range is the 80% prediction interval of the fitted model: it covers the scatter of past projects about the fit and the uncertainty in the fitted factors, but not overruns after FID (Table 6) or scope outside the plant.',
        left={0},
    )
    out["fig-tornado"] = figure(
        9, tornado(model),
        "What moves the cost of a typical 10 mtpa terminal: one factor at a time",
        "Each bar changes one input of the typical case in Table 8 and keeps the rest. Capacity runs from 5 to 20 mtpa; the region bars move the plant to Australia or another region and quote it on the basis those projects reported, including upstream (Table 7); "
        "brownfield uses its fitted multiplier from Table 7. Estimate uncertainty is the 80% prediction range; overrun after FID spans the 10th to 90th percentile of completed North American projects (Figure 7). No floating bar is drawn: one project carries that factor. Bars do not add.",
    )
    out.update(export_blocks(econ, trade))
    out.update(info_blocks(model, econ, trade, costs.ranges(points)))
    return out, values


def info_blocks(model: dict, econ: dict, trade: dict, ranges: tuple) -> dict[str, str]:
    """Figure 1 of each part. Placed after relabelling, so links use page file names."""
    link = lambda key, text, anchor="": f'<a href="{PAGES[key][0]}.html{anchor}">{text}</a>'  # noqa: E731
    captions = {
        1: (info.lead(model, econ),
            f"A typical 10 mtpa US Gulf Coast plant in 2026 dollars. Build cost: median and 80% range of a cost tool fitted to {model['model']['n']} public projects {R(90)}, {R(101)}. "
            f"Fixed fee: USD 2.75 per MMBtu {R(121)} on 90% of output {R(128)}. Running cost: operations and maintenance at USD 0.81 per MMBtu {R(128)}. "
            f"Cargo value: 2025 gas price plus the fee. Payback assumes full recovery of gas and fuel costs. Workings: {link('A', 'Appendix A')} and {link('C', 'Appendix C')}."),
        2: (info.cost(model, ranges),
            f"Upper part: lowest and highest cost per tonne reported at the decision to build, in the money of the year. The 2019 range is Golden Pass alone. The recent US range excludes the EPC-only price for Corpus Christi Stage 3. Values and sources: {link('A', 'Table A2', '#table-a2')}. "
            f"Box: the cost tool's median and 80% range {R(101)}. Lower part: published average shares of plant cost from 2014 {R(3)}."),
        3: (info.gates(trade),
            f"Sold share at Rio Grande Phase 1: 16.2 of 17.6 mtpa {R(11)}. The USD 21 billion at Plaquemines is the financing raised for both phases {R(37)}. Venture Global estimated their combined cost at USD 23.3 to 23.8 billion in its 2024 annual report {R(112)}. FERC approves onshore and nearshore sites {R(70)}. MARAD licensed the Delfin deepwater port {R(140)}. DOE reviews exports unless the destination qualifies for automatic treatment {R(139)}. "
            f"Build times run from the month of the decision to the month of first LNG, in the worldenergydata project table {R(90)}."),
        4: (info.cargo(econ),
            f"Full ship of 4.07 million MMBtu. Gas and fuel: 115% of the 2025 Henry Hub average {R(125)}, {R(128)}. Fee: USD 2.75 per MMBtu {R(121)}. Ship: charter at USD 60,000 a day {R(121)} for an assumed 12-day voyage, with gas boiled off on the way taken out of the sale. "
            f"Sale: the 2025 average European hub price (TTF) {R(127)}. Calculation: {R(101)}; workings in {link('C', 'Table C1', '#table-c1')}."),
        5: (info.payback(econ),
            f"Typical 10 mtpa plant at USD {num(model['typical']['total_usd_bn'])} billion, with 90% of output under contract and operations and maintenance at USD 0.81 per MMBtu {R(128)}. Fees: the lowest and highest at Sabine Pass {R(129)} and the IGU assumption {R(121)}. "
            f"The calculation assumes full recovery of gas and fuel costs and an 8% discount rate. No tax, interest or time to build. Calculation: {R(101)}; workings in {link('C', 'Table C2', '#table-c2')}."),
    }
    return {
        f"fig-info-{n}": figure("1", svg, title, caption).replace('<figure id="figure-1">', '<figure id="figure-1" class="info-fig">')
        for n, ((title, svg), caption) in captions.items()
    }


# ---------------------------------------------------------------------------
# Page assembly: numbers, links, road map and references
# ---------------------------------------------------------------------------


def _target(page: str, key: str, anchor: str) -> str:
    return f"#{anchor}" if key == page else f"{PAGES[key][0]}.html#{anchor}"


def _numbered(kind: str, table: dict, page: str, number: int) -> tuple[str, str]:
    """Label and link target of a series-wide figure or table number, seen from ``page``."""
    key, local = table[number]
    label = f"{kind} {local}"
    if key != page and key in "12345":
        label += f" of {PAGES[key][1]}"
    return label, _target(page, key, f"{kind.lower()}-{local.lower()}")


def relabel(html: str, page: str) -> str:
    """Turn series-wide figure, table and section numbers into those of ``page``."""
    kinds = {"figure": ("Figure", FIGURES), "table": ("Table", TABLES)}

    def linked(m):
        kind, table = kinds[m.group(1)]
        label, href = _numbered(kind, table, page, int(m.group(2)))
        return f'<a href="{href}">{label}</a>'

    def section(m):
        key, label = SECTIONS[m.group(1)]
        return f'<a href="{_target(page, key, m.group(1))}">Section {label}</a>'

    parts = re.split(r'(<a href="#(?:figure|table)-\d+">[^<]*</a>|<a href="#s\d[^"]*">Section \d</a>|<[^>]+>)', html)
    out = []
    for part in parts:
        if m := re.fullmatch(r'<a href="#(figure|table)-(\d+)">[^<]*</a>', part):
            out.append(linked(m))
        elif m := re.fullmatch(r'<a href="#(s\d[^"]*)">Section \d</a>', part):
            out.append(section(m))
        elif part.startswith("<"):
            out.append(re.sub(r'id="(figure|table)-(\d+)"', lambda m: 'id="' + _numbered(*kinds[m.group(1)], page, int(m.group(2)))[1].split("#")[1] + '"', part))
        else:
            part = re.sub(r"\b(Figure|Table) (\d+)\b", lambda m: _numbered(m.group(1), kinds[m.group(1).lower()][1], page, int(m.group(2)))[0], part)
            out.append(re.sub(r"\bSection (\d)\b(?! of the)", lambda m: "Section " + SECTIONS["s" + m.group(1)][1], part))
    return "".join(out)


ICON = '<svg class="ic" viewBox="0 0 44 44" aria-hidden="true" focusable="false"><circle class="ic-ring" cx="22" cy="22" r="19.5"/><g class="ic-g">{}</g></svg>'
DOT, ARROW = '<circle class="ic-fill" cx="22" cy="22" r="9"/>', '<path d="M14 22h15M24 17l5 5-5 5"/>'


def road_map(page: str) -> str:
    """The series road map at the foot of each part."""
    def cell(cls, icon, head, items):
        return (f'<li class="rm-c {cls}"><div class="rm-h">{ICON.format(icon)}<p class="rm-k"><strong>{head}</strong></p></div>\n<ul>'
                + "\n".join(items) + "</ul></li>")
    now = [f'<li aria-current="page">Part {n}: {title}{"" if title.endswith("?") else "."}</li>' for n, title in PARTS if n == page]
    others = [f'<li><a href="{PAGES[n][0]}.html">Part {n}: {title}</a></li>' for n, title in PARTS if n != page]
    others += [f'<li><a href="{slug}.html">Part {n}: {title}</a></li>' for n, (slug, title) in OTHER_PARTS.items()]
    later = [f"<li>Part {n}: {title}; {state}.</li>" for n, title, state in LATER]
    apps = " · ".join(f'<a href="{PAGES[k][0]}.html">Appendix {k}: {title}</a>' for k, title in APPENDICES)
    head = "Next in this series" if page == "1" else "The other parts"
    return (
        '<section class="rm smap" id="road" aria-labelledby="road-h">\n'
        f'<h2 id="road-h">{"Next in this series" if page == "1" else "LNG export terminals: the series"}</h2>\n<ol class="rm-row">\n'
        + "\n".join((cell("rm-now", DOT, "This part", now), cell("rm-next", ARROW, head, others), cell("rm-next", ARROW, "Later", later)))
        + f'\n</ol>\n<p class="rm-cat"><strong>The details.</strong> {apps}</p>\n</section>'
    )


def appendix_nav(page: str) -> str:
    parts = " · ".join([f'<a href="{PAGES[n][0]}.html">Part {n}: {title}</a>' for n, title in PARTS]
                       + [f'<a href="{slug}.html">Part {n}: {title}</a>' for n, (slug, title) in OTHER_PARTS.items()])
    apps = " · ".join(f"Appendix {k}: {title} (this page)" if k == page else f'<a href="{PAGES[k][0]}.html">Appendix {k}: {title}</a>' for k, title in APPENDICES)
    return f'<section class="smap" id="road" aria-labelledby="road-h">\n<h2 id="road-h">LNG export terminals: the series</h2>\n<p class="small">{parts}</p>\n<p class="small">{apps}</p>\n</section>'


def reference_items() -> dict[int, str]:
    """The full source list, read from Appendix D."""
    html = (BLOG / f"{PAGES['D'][0]}.html").read_text(encoding="utf-8")
    items = re.findall(r'<li id="ref-(\d+)" value="\1">.*?</li>', html, re.S)
    full = {int(m.group(1)): m.group(0) for m in re.finditer(r'<li id="ref-(\d+)" value="\1">.*?</li>', html, re.S)}
    if not items or len(items) != len(full):
        raise ValueError("Appendix D source list is empty or has a repeated number")
    return full


def references(html: str, full: dict[int, str]) -> str:
    body = re.sub(r"<!-- gen:refs -->.*?<!-- /gen:refs -->", "", html, flags=re.S)
    cited = sorted({int(n) for n in re.findall(r'href="#ref-(\d+)"', body)})
    return (
        '<ol class="refs">\n' + "\n".join(full[n] for n in cited) + "\n</ol>\n"
        f'<p class="small">Source numbers are the same on every page of the series. The full list of {len(full)} sources is in <a href="{PAGES["D"][0]}.html#references">Appendix D</a>.</p>'
    )


def build_pages() -> dict[Path, tuple[str, str]]:
    """Each page's current text and its freshly generated text."""
    made, values = blocks()
    if set(made) != set(PLACEMENT):
        raise ValueError(f"blocks without a page: {sorted(set(made) ^ set(PLACEMENT))}")
    full = reference_items()
    out = {}
    for page, (slug, _) in PAGES.items():
        path = BLOG / f"{slug}.html"
        old = new = path.read_text(encoding="utf-8")
        for name, body in made.items():
            if PLACEMENT[name] == page:
                new = replace_block(new, name, body if name.startswith("fig-info") else relabel(body, page))
        new = re.sub(r"(<!-- lng:([\w-]+) -->).*?(<!-- /lng -->)",
                     lambda m: m[1] + values[m[2]] + m[3], new)
        new = replace_block(new, "road", road_map(page) if page in "12345" else appendix_nav(page))
        if page != "D":
            new = replace_block(new, "refs", references(new, full))
        out[path] = (old, new)
    return out


# ---------------------------------------------------------------------------
# Article update
# ---------------------------------------------------------------------------


def replace_block(html: str, name: str, body: str) -> str:
    pattern = re.compile(rf"(<!-- gen:{re.escape(name)} -->\n)(.*?)(<!-- /gen:{re.escape(name)} -->)", re.S)
    if not pattern.search(html):
        raise KeyError(f"marker gen:{name} not found on its page")
    return pattern.sub(lambda m: m.group(1) + body + "\n" + m.group(3), html, count=1)


def read_csv(name: str) -> list[dict[str, str]]:
    with (DATA / name).open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--land-source", type=Path, help="folder with ne_110m_land.geojson and ne_50m_land.geojson")
    args = parser.parse_args(argv)
    if args.land_source:
        n1 = prep_land(args.land_source / "ne_110m_land.geojson", DATA / "land_world_110m.json", tol=0.35, min_area=2.0)
        n2 = prep_land(args.land_source / "ne_50m_land.geojson", DATA / "land_gulf_50m.json", tol=0.02, min_area=0.002, bbox=(GULF[0] - 0.5, GULF[2] - 0.5, GULF[1] + 0.5, GULF[3] + 0.5))
        print("land rings", n1, n2)
    stale = 0
    for path, (old, new) in build_pages().items():
        if new == old:
            continue
        if args.check:
            print(f"{path.name} differs from a fresh generation", file=sys.stderr)
            stale = 1
        else:
            path.write_text(new, encoding="utf-8")
    if stale:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
