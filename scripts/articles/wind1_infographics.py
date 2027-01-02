"""Build one infographic for each of Parts 1A to 1E of the Offshore wind farms series.

Each infographic is written twice: as an inline SVG snippet that uses the CSS
classes of content/partials/wind-part1-style.html, and as a standalone SVG with
fixed light colours for sharing. Model results come from the stored digitalmodel
run and the capacity totals from the stored EIA series. Published values are
listed below with the reference number used in the articles.

    uv run python scripts/articles/wind1_infographics.py OUT_DIR
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

from wind1_bottom_up_figures import DATA, NREL_GROSS_CF, NREL_NET_CF, esc, fmt
from wind1_costs import CPI, FIXED, FULL, GROUPS, ITEMS, share

ASSETS = DATA.parent / "infographics"
W = 480

# Reference [1], NREL Cost of Wind Energy Review: 2024 Edition, slides 7, 36, 37, 41 and 42 (2023 USD)
NREL_OPEX, NREL_FCR, NREL_LCOE, NREL_WIND = 135, 0.0676, 117, 9.05
# Reference [3], IRENA, 2024 USD per kW
IRENA_2010, IRENA_2024 = 5518, 2852
# References [9], [10], GBP per MWh in 2012 prices
AR6, AR7_EW = 58.87, 65.45

LIGHT = """
.c-bg{fill:#ffffff}.c-band{fill:#f5f8fa}.c-ink{fill:#111418}.c-mut{fill:#4a5560}.c-inv{fill:#ffffff}
.b-in{fill:#f4f8fb;stroke:#9fb3c2;stroke-width:1.2}.b-navy{fill:#173f56}.b-track{fill:#e3e8ed}
.b-hatch{fill:#ffffff;stroke:#173f56;stroke-width:1.6}
.c-flow{stroke:#4a5560;stroke-width:2}.c-arrow{fill:#4a5560}
"""


class Canvas:
    def __init__(self, key: str, height: int, title: str, desc: str) -> None:
        self.key, self.h, self.title, self.desc = key, height, title, desc
        self.out: list[str] = [f'<rect class="c-bg" width="{W}" height="{height}"/>']

    def text(self, x: float, y: float, s: str, size: float = 17, cls: str = "c-ink", bold: bool = False, anchor: str = "start") -> None:
        weight = ' font-weight="700"' if bold else ""
        anch = f' text-anchor="{anchor}"' if anchor != "start" else ""
        self.out.append(f'<text class="{cls}" x="{x:g}" y="{y:g}" font-size="{size:g}"{weight}{anch}>{esc(s)}</text>')

    def rect(self, x: float, y: float, w: float, h: float, cls: str = "b-in", rx: float = 4) -> None:
        self.out.append(f'<rect class="{cls}" x="{x:g}" y="{y:g}" width="{w:.1f}" height="{h:g}" rx="{rx:g}"/>')

    def down(self, x: float, y1: float, y2: float) -> None:
        self.out += [f'<line class="c-flow" x1="{x:g}" x2="{x:g}" y1="{y1:g}" y2="{y2 - 6:g}"/>',
                     f'<path class="c-arrow" d="M{x:g},{y2:g} l-6,-9 h12 z"/>']

    def head(self, title: str, sub: str) -> None:
        self.text(16, 32, title, 23, bold=True)
        self.text(16, 56, sub, 15.5, "c-mut")

    def svg(self, standalone: bool) -> str:
        k = self.key
        # 2.5 times the viewBox: 1,200 px wide, for sharing
        size = f' width="{W * 2.5:g}" height="{self.h * 2.5:g}"' if standalone else ' class="info"'
        style = f"<style>{LIGHT}</style>" if standalone else ""
        return (f'<svg{size} viewBox="0 0 {W} {self.h}" role="img" aria-labelledby="{k}-t {k}-d" '
                f'xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Helvetica, Arial, sans-serif">\n'
                f'<title id="{k}-t">{esc(self.title)}</title>\n<desc id="{k}-d">{esc(self.desc)}</desc>\n{style}'
                + "\n".join(self.out) + "\n</svg>\n")


def part_1a() -> Canvas:
    rows = [("Turbine", GROUPS["turbine"]), ("Installation", GROUPS["installation"]),
            ("Foundation", GROUPS["foundation"]), ("Cables, substation", GROUPS["electrical"]),
            ("Development", GROUPS["development"]), ("Other costs", GROUPS["soft"])]
    mwh = 8.76 * NREL_NET_CF / 100
    charge = NREL_FCR * FULL
    lcoe = (charge + NREL_OPEX) / mwh
    assert round(lcoe) == NREL_LCOE
    desc = (f"Fixed-bottom construction costs {FIXED:,.1f} in 2024 USD per kW. "
            + ", ".join(f"{n} {v * CPI:,.1f} ({share(v):.0f}%)" for n, v in rows)
            + f". Excludes lease, construction financing and decommissioning. "
            f"NREL uses its full 2023 cost of USD {FULL:,} per kW for power. At 6.76%, annual recovery "
            f"is USD {charge:.0f} per kW. Add USD {NREL_OPEX} to run it and divide by {mwh:.2f} MWh "
            f"for USD {lcoe:.0f} per MWh. A lease, buyer, subsidy, grid access and policy affect the decision.")
    c = Canvas("i1a", 726, "What an offshore wind farm costs", desc)
    c.head("What an offshore wind farm costs", "US fixed-bottom reference farm · 600 MW")
    c.text(16, 91, f"Construction · {FIXED:,.1f} in 2024 USD/kW", 20, bold=True)
    for i, (n, v) in enumerate(rows):
        y = 102 + i * 29
        c.text(16, y + 20, n)
        width = v / GROUPS["turbine"] * 158
        c.rect(172, y + 5, width, 20, "b-navy", 2)
        c.text(180 + width, y + 20, f"{v * CPI:,.1f}  ({share(v):.0f}%)", 16)
    c.text(16, 296, "Excludes lease, financing and decommissioning", 15, "c-mut")
    c.rect(0, 311, 480, 2, "b-track", 0)
    c.text(16, 343, f"Power · full cost of {FULL:,} in 2023 USD/kW", 19, bold=True)
    for i, (a, b, d) in enumerate([("Recover 6.76%", f"USD {charge:.0f}", "a year per kW"),
                                   ("+ run it", f"USD {NREL_OPEX}", "a year per kW"),
                                   ("÷ power made", f"{mwh:.2f} MWh", "a year per kW")]):
        x = 16 + i * 152
        c.rect(x, 364, 144, 82)
        c.text(x + 10, 386, a, 16)
        c.text(x + 10, 412, b, 20, bold=True)
        c.text(x + 10, 435, d, 15, "c-mut")
    c.down(240, 450, 476)
    c.rect(16, 480, 448, 50, "b-navy")
    c.text(240, 513, f"Power costs USD {lcoe:.0f} per MWh", 23, "c-inv", True, "middle")
    c.text(16, 564, "Five things decide if it gets built", 18, bold=True)
    for i, (a, b) in enumerate([("A lease", "a place to stand"), ("A buyer", "for the power"),
                                ("A subsidy", "or tax credit"), ("A wire", "to the grid")]):
        x, y = 16 + (i % 2) * 228, 576 + (i // 2) * 46
        c.rect(x, y, 220, 38)
        c.text(x + 10, y + 25, a, 17, bold=True)
        c.text(x + 102, y + 25, b, 15, "c-mut")
    c.rect(16, 668, 448, 38)
    c.text(26, 693, "Politics that hold still", 17, bold=True)
    c.text(226, 693, "a change can undo the rest", 15, "c-mut")
    return c


def part_1b() -> Canvas:
    with open(DATA / "fig6-us-wind-capacity-onshore-offshore.csv") as fh:
        last = list(csv.reader(fh))[-1]
    on_gw, off_mw = float(last[1]) / 1000, float(last[2])
    onshore = [("1999", "2,000 MW ordered", "by Texas law"), ("2001", "278 MW", "King Mountain, Texas"),
               ("2009", "17% curtailed", "Texas wind with no wire"), ("2014", "0.5% curtailed", "after USD 6.9 bn of lines"),
               ("2026", f"{on_gw:.0f} GW", "on land in the US")]
    offshore = [("1991", "5 MW", "first farm, Denmark"), ("2002", "158 MW", "Horns Rev 1, Denmark"),
                ("2016", "30 MW", "first US farm"), ("2025", "92.5 GW", "at sea worldwide"),
                ("2026", f"{fmt(off_mw)} MW", "at sea in the US")]
    desc = ("Two columns of dates. On land: " + "; ".join(" ".join(r) for r in onshore) + ". At sea: "
            + "; ".join(" ".join(r) for r in offshore) + ". Each farm needed four things: a lease, a buyer, a subsidy and a wire.")
    c = Canvas("i1b", 640, "How wind got here", desc)
    c.head("How wind got here", "West Texas to the open sea, 1991 to 2026")
    for j, (name, rows) in enumerate([("On land", onshore), ("At sea", offshore)]):
        x = 16 + j * 228
        c.rect(x, 72, 220, 34, "b-navy")
        c.text(x + 110, 95, name, 18, "c-inv", True, "middle")
        for i, (yr, big, small) in enumerate(rows):
            y = 116 + i * 84
            if i:
                c.down(x + 24, y - 14, y)
            c.rect(x, y, 220, 70)
            c.text(x + 10, y + 27, yr, 16, "c-mut", True)
            c.text(x + 56, y + 28, big, 18, bold=True)
            c.text(x + 10, y + 54, small, 16)
    c.rect(16, 546, 448, 78, "b-navy")
    c.text(240, 576, "Every farm needed four things:", 18, "c-inv", True, "middle")
    c.text(240, 604, "a lease, a buyer, a subsidy and a wire", 18, "c-inv", False, "middle")
    return c


def part_1c() -> Canvas:
    chain = [("Turbine", "turns wind into power", GROUPS["turbine"]),
             ("Foundation", "holds the turbine up", GROUPS["foundation"]),
             ("Array cables", "link turbines at 66 kV", ITEMS["Array cable"]),
             ("Offshore substation", "raises the voltage", ITEMS["Offshore substation"]),
             ("Export cable", "brings power ashore", ITEMS["Export cable"])]
    rest = [("Installation", "putting it in place", GROUPS["installation"]),
            ("Development", "planning and permits", GROUPS["development"]),
            ("Other costs", "risk cover and start-up", GROUPS["soft"])]
    hw = sum(v for *_, v in chain)
    desc = ("Construction in 2024 USD per kW for a 600 MW fixed-bottom farm, excluding lease, "
            "financing and decommissioning. Hardware in order of power flow, "
            + ", ".join(f"{n} {v * CPI:,.1f}" for n, _, v in chain) + ". Other work, "
            + ", ".join(f"{n} {v * CPI:,.1f}" for n, _, v in rest)
            + f". Hardware accounts for {share(hw):.0f}% of {FIXED:,.1f} in 2024 USD per kW.")
    c = Canvas("i1c", 664, "Follow the power ashore", desc)
    c.head("Follow the power ashore", "US fixed-bottom construction · 2024 USD per kW")
    def row(y: float, n: str, d: str, v: float, cls: str) -> None:
        c.text(50, y + 18, n, 17, bold=True)
        c.text(50, y + 38, d, 15, "c-mut")
        w = v / GROUPS["turbine"] * 147
        c.rect(228, y + 8, w, 24, cls, 2)
        c.text(236 + w, y + 26, fmt(v * CPI, 1), 18, bold=True)

    for i, (n, d, v) in enumerate(chain):
        y = 74 + i * 56
        if i:
            c.down(28, y - 24, y)
        c.out.append(f'<circle class="b-navy" cx="28" cy="{y + 16}" r="14"/>')
        c.text(28, y + 22, str(i + 1), 17, "c-inv", True, "middle")
        row(y, n, d, v, "b-navy")
    c.text(16, 376, "And the work that is not hardware", 18, bold=True)
    for i, (n, d, v) in enumerate(rest):
        row(390 + i * 54, n, d, v, "b-hatch")
    c.rect(16, 562, 448, 62, "b-navy")
    c.text(240, 588, f"Construction totals USD {FIXED:,.1f} per kW", 20, "c-inv", True, "middle")
    c.text(240, 612, f"Hardware accounts for {share(hw):.0f}%, including {share(GROUPS['turbine']):.0f}% for turbines", 16, "c-inv", False, "middle")
    c.text(16, 648, "Excludes lease, financing and decommissioning", 15, "c-mut")
    return c


def part_1d() -> Canvas:
    rise = 100 * (AR7_EW / AR6 - 1)
    desc = (f"World average cost to build fell from USD {fmt(IRENA_2010)} per kW in 2010 to {fmt(IRENA_2024)} in 2024, in 2024 dollars. "
            "But materials, labour and components rose 30% to 50% from 2021. UK auctions for fixed-bottom wind: none awarded in 2023; "
            f"GBP {AR6} per MWh in 2024; GBP {AR7_EW} in January 2026 for England and Wales, in 2012 prices, up {rise:.1f}%. "
            "In the US, eight projects cancelled their power contracts, new leasing stopped in January 2025 and five leases were paused in December 2025.")
    c = Canvas("i1d", 640, "Offshore wind: the price turned", desc)
    c.head("Offshore wind: the price turned", "What happened to costs, auctions and US projects")
    c.text(16, 92, "1. Costs fell from 2010 to 2024", 18, bold=True)
    for i, (yr, v) in enumerate([("2010", IRENA_2010), ("2024", IRENA_2024)]):
        y = 102 + i * 32
        c.text(16, y + 20, yr)
        c.rect(66, y + 3, v / IRENA_2010 * 250, 24, "b-navy", 2)
        c.text(74 + v / IRENA_2010 * 250, y + 21, fmt(v), 18, bold=True)
    c.text(16, 186, "World average to build, USD per kW (2024 money)", 15, "c-mut")
    c.down(240, 196, 220)
    c.rect(16, 224, 448, 62, "b-navy")
    c.text(240, 250, "2. But inputs rose 30% to 50%", 20, "c-inv", True, "middle")
    c.text(240, 274, "materials, labour and components since 2021", 16, "c-inv", False, "middle")
    c.down(240, 290, 314)
    c.text(16, 338, "3. UK buyers had to pay more", 18, bold=True)
    for i, (yr, v) in enumerate([("2023", 0.0), ("2024", AR6), ("2026", AR7_EW)]):
        y = 348 + i * 32
        c.text(16, y + 20, yr)
        if v:
            w = v / AR7_EW * 250
            c.rect(66, y + 3, w, 24, "b-navy", 2)
            c.text(74 + w, y + 21, f"{v:.2f}", 18, bold=True)
        else:
            c.text(66, y + 20, "no offshore wind awarded", 17, bold=True)
    c.text(16, 464, f"Auction price, GBP per MWh (2012 money), up {rise:.0f}%", 15, "c-mut")
    c.text(16, 504, "4. US projects stopped or paused", 18, bold=True)
    for i, (a, b1, b2) in enumerate([("8", "power contracts", "cancelled"), ("5", "leases paused,", "Dec 2025"),
                                     ("No", "new US leasing", "since Jan 2025")]):
        x = 16 + i * 152
        c.rect(x, 516, 144, 106)
        c.text(x + 72, 556, a, 34, bold=True, anchor="middle")
        c.text(x + 72, 584, b1, 16, anchor="middle")
        c.text(x + 72, 606, b2, 16, anchor="middle")
    return c


def part_1e() -> Canvas:
    r = json.loads((DATA / "bottom-up-workflow-results.json").read_text())
    e, f = r["energy"], r["foundation"]
    wake = e["wakes"][e["main_wake_model"]]["wake_loss_pct"]
    days = sum(op["elapsed_days"] for op in r["installation"]["campaign"])
    rows = [("Wind at hub height", f"{r['resource']['mean_speed_hub_ms']:.2f} m/s", f"{NREL_WIND:.2f} m/s"),
            ("Gross capacity factor", f"{100 * e['gross_cf']:.1f}%", f"{NREL_GROSS_CF:.1f}%"),
            ("Lost to wakes", f"{wake:.1f}%", "–"),
            ("Net capacity factor", f"{100 * e['net_cf']:.1f}%", f"{NREL_NET_CF:.1f}%"),
            ("Steel in one monopile", f"{fmt(f['mass_t'])} t", "–"),
            ("Vessel days to install", fmt(days), "–"),
            ("Full capital cost per kW", f"USD {fmt(r['cost']['total_usd_per_kw'])}", f"USD {fmt(FULL)}")]
    lcoe = r["lcoe"]["fcr_usd_per_mwh"]
    share = 100 * r["cost"]["bottom_up_share"]
    desc = ("Costs in 2023 USD include lease, financing and decommissioning. Model result, then the NREL reference where one is published: "
            + "; ".join(f"{a} {b}" + (f" against {d}" if d != "–" else "") for a, b, d in rows)
            + f". Cost of power: USD {lcoe:.0f} per MWh against {NREL_LCOE}. So far {share:.0f}% of the cost is built from quantities.")
    c = Canvas("i1e", 640, "A wind farm from the bottom up", desc)
    c.head("A wind farm from the bottom up", "600 MW · 40 turbines of 15 MW · full costs in 2023 USD")
    for x, w, a, b in [(16, 220, "In: one buoy", "hourly, all of 2023"), (244, 220, "In: one turbine", "IEA 15 MW power table")]:
        c.rect(x, 72, w, 58)
        c.text(x + 12, 96, a, 18, bold=True)
        c.text(x + 12, 119, b, 16)
    c.down(240, 134, 158)
    c.text(330, 180, "Model", 16, "c-mut", True, "end")
    c.text(464, 180, "Published*", 16, "c-mut", True, "end")
    for i, (a, b, d) in enumerate(rows):
        y = 190 + i * 44
        if i % 2 == 0:
            c.rect(8, y, 464, 44, "c-band", 0)
        c.text(16, y + 28, a, 16.5)
        c.text(330, y + 28, b, 17.5, bold=True, anchor="end")
        c.text(464, y + 28, d, 16.5, anchor="end")
    c.down(240, 502, 526)
    c.rect(16, 530, 448, 62, "b-navy")
    c.text(240, 556, f"Power at USD {lcoe:.0f} per MWh (published: {NREL_LCOE})", 18.5, "c-inv", True, "middle")
    c.text(240, 580, f"{share:.0f}% of the cost is built from quantities so far", 16, "c-inv", False, "middle")
    c.text(16, 618, "* NREL reference farm, 12 MW turbines, other site", 15, "c-mut")
    return c


def main(out_dir: str) -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    for name, build in {"1a": part_1a, "1b": part_1b, "1c": part_1c, "1d": part_1d, "1e": part_1e}.items():
        c = build()
        (out / f"infographic-{name}.svg.html").write_text(c.svg(False))
        (ASSETS / f"offshore-wind-part-{name}.svg").write_text(c.svg(True))


if __name__ == "__main__":
    main(sys.argv[1])
