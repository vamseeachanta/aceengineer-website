"""Nominal capital costs for Part 2 and Appendix A, in USD million and mtpa.

Use the reference class for matching plant costs. The chart also shows the
alternative scopes and capacity ranges cited in Table A2. Only the five recent
US project totals enter the comparison with Golden Pass. Contract prices and
later estimates are labelled separately.
"""

from __future__ import annotations

from dataclasses import dataclass
from html import escape
from statistics import median


@dataclass(frozen=True)
class Point:
    name: str
    year: int
    region: str
    fid: tuple[int, ...]
    latest: tuple[int, ...]
    note: str
    epc_only: bool = False


def rates(costs, capacities) -> tuple[int, ...]:
    """Divide each cost by each applicable capacity and retain the endpoints."""
    values = [float(cost) / float(cap) for cost in costs for cap in capacities]
    return tuple(sorted({round(min(values)), round(max(values))})) if values else ()


def label(values) -> str:
    return " to ".join(f"{v:,}" for v in values)


def points(ref: dict[str, dict]) -> list[Point]:
    def project(key, name, note, *, capacity=None, fid=None, latest=False):
        r = ref[key]
        caps = capacity or (r["CAPACITY_MTPA"],)
        costs = fid or (r["FID_COST_USD_MM"],)
        later = (r["LATEST_COST_USD_MM"],) if latest is True else latest or ()
        region = {"Australia": "au", "United States": "us"}.get(r["COUNTRY"], "ot")
        return Point(name, int(r["FID_YEAR"]), region, rates(costs, caps), rates(later, caps), note,
                     epc_only=r["COST_SCOPE_CLASS"] == "epc_only")

    rio = ref["rio_grande_lng_p1"]
    return [
        project("gorgon_lng", "Gorgon", "FID USD 37 bn implied, final USD 54 bn, 15.6 mtpa.", latest=True),
        project("qclng", "Queensland Curtis LNG", "USD 15 bn at FID, USD 20.4 bn revised, 8.5 mtpa, includes coal seam gas fields.", latest=True),
        project("glng", "Gladstone LNG", "USD 16 bn at FID, USD 18.5 bn in 2012, 7.8 mtpa, includes upstream.", latest=True),
        project("aplng", "Australia Pacific LNG", "USD 20 bn for two trains, 9 mtpa."),
        project("wheatstone_lng", "Wheatstone", "USD 29 bn at FID, USD 34 bn latest, 8.9 mtpa.", latest=True),
        project("prelude_flng", "Prelude FLNG", "USD 10.8 to 12.6 bn guidance, about USD 19.3 bn implied later, 3.6 mtpa.",
                fid=(10800, 12600), latest=(19300,)),
        project("ichthys_lng", "Ichthys", "USD 34 bn at FID, USD 40 to 45 bn latest, 8.4 mtpa.", latest=(40000, 45000)),
        project("coral_south_flng", "Coral South FLNG", "USD 7 bn reported, 3.4 mtpa, includes six subsea wells.", latest=True),
        Point("LNG Canada Phase 1", 2018, "ot", rates((14000, 18000), (14,)), (), "USD 14 to 18 bn plant estimates, 14 mtpa."),
        project("golden_pass_lng", "Golden Pass", "USD 9.25 to 10 bn at FID, USD 11.6 bn by 2022, 16 mtpa.",
                capacity=(16,), fid=(9250, 10000), latest=True),
        project("mozambique_lng", "Mozambique LNG", "USD 20 bn reported, 12.88 mtpa.", latest=True),
        project("nfe_qatar", "Qatar North Field East", "USD 28.75 bn, 32 to 33 mtpa.", capacity=(32, 33)),
        project("corpus_christi_stage3", "Corpus Christi Stage 3",
                "EPC only, using 10 mtpa. Both prices exclude owner's costs and the pipeline.", latest=True),
        project("port_arthur_lng_p1", "Port Arthur Phase 1", "USD 13 bn, 13 to 13.5 mtpa.", capacity=(13, 13.5), latest=True),
        project("rio_grande_lng_p1", "Rio Grande Phase 1",
                f"USD {float(rio['FID_COST_USD_MM']) / 1000:.1f} bn including financing costs, {rio['CAPACITY_MTPA']} mtpa.", latest=True),
        project("louisiana_lng", "Woodside Louisiana LNG", "USD 15.9 bn plant, USD 17.5 bn total, 16.5 mtpa.", fid=(15900, 17500)),
        project("rio_grande_t4", "Rio Grande Train 4", "USD 6.7 bn, about 6 mtpa, brownfield.", latest=True),
        project("rio_grande_t5", "Rio Grande Train 5", "USD 6.7 bn, about 6 mtpa, brownfield.", latest=True),
    ]


def recent_us(data):
    return [p for p in data if p.region == "us" and 2022 <= p.year <= 2025 and not p.epc_only]


def bounds(data):
    values = [v for p in data for v in p.fid]
    return min(values), max(values)


def _marker(region, x, y, *, small=False, later=False):
    cls = "m-" + region + (" open" if later else "")
    if region == "us":
        return f'<circle class="{cls}" cx="{x:.1f}" cy="{y:.1f}" r="{4.5 if small else 6}"/>'
    if region == "au":
        w = 8.0 if small else 11
        return f'<rect class="{cls}" x="{x-w/2:.1f}" y="{y-w/2:.1f}" width="{w}" height="{w}" rx="1.5"/>'
    r = 6 if small else 7.5
    return f'<path class="{cls}" d="M{x:.1f} {y-r:.1f}L{x+r:.1f} {y:.1f}L{x:.1f} {y+r:.1f}L{x-r:.1f} {y:.1f}Z"/>'


def chart(data, font):
    """Part 2, Figure 2. The scale, symbols and row spacing follow the original plot."""
    bottom = 64 + 24 * len(data)
    height = bottom + 58
    us = bounds(p for p in data if p.region == "us")

    def x(v):
        return 236 + 496 * v / 6000

    out = [
        f'<svg class="chart" viewBox="0 0 760 {height}" role="img" aria-labelledby="f2-t f2-d" xmlns="http://www.w3.org/2000/svg" {font}>',
        '<title id="f2-t">Figure 2. Reported capital cost per tonne per annum of capacity, by project and year of FID</title>',
        '<desc id="f2-d">Dot plot. One row per project, in order of final investment decision from 2009 to 2025. '
        'Horizontal axis: reported capital cost in US dollars per tonne per annum of capacity, nominal money of each report, 0 to 6,000. '
        'A filled marker is the cost at FID, a bar is a range where sources or scopes differ, and an open marker is the latest reported cost. '
        'Australian projects sanctioned 2009 to 2012 sit at about 1,770 to 4,050 at FID and 2,370 to 5,360 at their latest figures. '
        f'US Gulf Coast projects span {label(us)} including the EPC-only contract at Corpus Christi. Table A2 gives every value and its basis.</desc>',
        f'<rect class="c-bg" width="760" height="{height}"/>',
        _marker("us", 26, 22),
        '<text class="c-ink" x="38" y="26">US Gulf Coast</text>',
        _marker("au", 196, 22),
        '<text class="c-ink" x="208" y="26">Australia</text>',
        _marker("ot", 326, 22),
        '<text class="c-ink" x="338" y="26">Other regions</text>',
        _marker("us", 496, 22, later=True),
        '<text class="c-ink" x="508" y="26">latest reported (open)</text>',
        '<text class="c-mut" x="20" y="48">Filled: at FID. Bar: range across sources or scope. Dashed: growth after FID.</text>',
    ]
    for tick in range(0, 6001, 1000):
        out.append(f'<line class="c-grid" x1="{x(tick):.1f}" x2="{x(tick):.1f}" y1="58" y2="{bottom}"/>')
        out.append(f'<text class="c-mut" x="{x(tick):.1f}" y="{bottom+18}" text-anchor="middle">{tick:,}</text>')
    out.append(f'<text class="c-ink" x="484.0" y="{bottom+42}" text-anchor="middle">USD per tonne per annum of capacity (nominal, as reported, scopes differ)</text>')
    for i, p in enumerate(data):
        y = 76 + i * 24
        if i % 2 == 0:
            out.append(f'<rect class="c-band" x="0" y="{y-12:.1f}" width="760" height="24"/>')
        out.append(f'<text class="c-ink" x="224" y="{y+4.5}" text-anchor="end">{escape(p.name)} ({p.year})</text>')
        later = f", {label(p.latest)} latest" if p.latest else ""
        title = f"{p.name}, FID {p.year}: {label(p.fid)} USD/tpa at FID{later}. {p.note}"
        out.append(f'<g class="pt"><title>{escape(title)}</title>')
        out.append(f'<rect class="hit" x="236" y="{y-12:.1f}" width="496" height="24"/>')
        # An unchanged estimate has one marker at the same price [90].
        changed = p.latest if p.latest != p.fid else ()
        growth = (p.fid[-1], changed[0]) if changed else ()
        for cls, pair in (("grow", growth), ("rng", p.fid), ("rng", changed)):
            if len(pair) == 2:
                out.append(f'<line class="c-{cls} l-{p.region}" x1="{x(pair[0]):.1f}" x2="{x(pair[1]):.1f}" y1="{y:.1f}" y2="{y:.1f}"/>')
        out.append("".join(_marker(p.region, x(v), y, small=len(p.fid) == 2) for v in p.fid))
        out.extend(_marker(p.region, x(v), y, later=True) for v in changed)
        out.append("</g>")
    return "\n".join([*out, "</svg>"])


def _half_up(value: float) -> int:
    return int(value + 0.5)


def range_rows(data, typical: dict) -> list[dict]:
    """Part 2, Figure 1: rows for the shared range bars (docs/article-parts.md).

    Low and high are the lowest and highest cost per tpa at FID in the group. The median is taken over projects. A project
    reported as a range counts at its midpoint. The last row is the cost tool's median and
    80% range for a new 10 mtpa US plant in 2026 dollars, the value used in Parts 1 and 5.
    """
    groups = (
        ("US Gulf Coast, 2019 (Golden Pass)", [p for p in data if p.region == "us" and p.year == 2019]),
        ("Qatar, 2021 (North Field East)", [p for p in data if p.name == "Qatar North Field East"]),
        ("US Gulf Coast, 2022 to 2025 (5 projects)", recent_us(data)),
        ("Australia, 2009 to 2012 (7 projects)", [p for p in data if p.region == "au"]),
    )
    rows = []
    for label_, group in groups:
        lo, hi = bounds(group)
        middle = median(sum(p.fid) / len(p.fid) for p in group)
        rows.append({"label": label_, "low": lo, "median": _half_up(middle), "high": hi,
                     "source": "Reported at FID, money of the year, Table A2",
                     "year": max(p.year for p in group)})
    rows.append({"label": "New 10 mtpa US plant, cost tool, 2026 dollars",
                 "low": _half_up(typical["low_usd_per_tpa"]), "median": _half_up(typical["usd_per_tpa"]),
                 "high": _half_up(typical["high_usd_per_tpa"]),
                 "source": "Cost tool fitted to public projects, 80% range", "year": 2026})
    return rows
