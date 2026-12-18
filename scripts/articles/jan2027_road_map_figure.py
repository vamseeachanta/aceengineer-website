"""Figure 1 of the January 2027 road map article: planned releases by theme and week.

Writes the SVG to assets/articles/january-2027-road-map/january-2027-releases.svg and
inlines the same SVG into content/blog/january-2027-road-map.html between the
<!-- fig1:start --> and <!-- fig1:end --> markers.

Run from the repository root:  uv run --no-project python scripts/articles/jan2027_road_map_figure.py

Every slot below comes from the draft pull requests and road maps named in the
article. "fixed" items take their week from the weekly series cadence; "open"
items are drafted with no week set. Nothing here is a commitment.
"""

from html import escape
from pathlib import Path
import re
import textwrap

ROOT = Path(__file__).resolve().parents[2]
SVG_OUT = ROOT / "assets/articles/january-2027-road-map/january-2027-releases.svg"
PAGE = ROOT / "content/blog/january-2027-road-map.html"

# Columns: index 0 is before January, 1 to 4 are the January weeks, 5 is February on.
COLUMNS = ["Before January", "4 to 8 Jan", "11 to 15 Jan", "18 to 22 Jan", "25 to 29 Jan", "February on"]

# (lane title, [rows]); each row is a list of (first column, last column, kind, label).
# kind: "fixed" = week set by the weekly cadence (planned), "open" = drafted, week not fixed,
# "slot" = proposed slot before January, subject to approval.
LANES = [
    ("Offshore wind farms", [
        [(0, 0, "slot", "Part 1: cost and limits (18 Dec*)"),
         (1, 1, "fixed", "Part 2: monopiles and jackets"),
         (2, 2, "fixed", "Part 3: mooring by water depth"),
         (3, 3, "fixed", "Part 4: anchors and caissons"),
         (4, 4, "fixed", "Part 5: dynamic array cables"),
         (5, 5, "fixed", "Parts 6 to 11, one a week")],
        [(1, 4, "open", "Part 0: offshore wind foundations start with the soil (drafted, week not fixed)")],
    ]),
    ("Fatigue", [
        [(5, 5, "fixed", "Series page and Governing welds Parts 1, 2")],
    ]),
    ("Megaproject costs", [
        [(0, 0, "slot", "LNG and AI data centers Part 1 (18 Dec*)"),
         (1, 4, "open", "LNG Parts 2 and 3 with the series page; AI data centers Part 2 (drafted, weeks not fixed)")],
        [(1, 4, "open", "Cost series road map and first findings page (drafted, week not fixed)"),
         (5, 5, "fixed", "Wind cost walk-throughs")],
    ]),
    ("MCP server and tools", [
        [(0, 0, "slot", "MCP article (18 Dec*)"),
         (1, 4, "open", "Engine moves to digitalmodel, remaining tools ported one a day, same URL (planned, no dates)")],
    ]),
    ("Short technical notes", [
        [(1, 4, "open", "Five notes drafted: wall thickness, catenary, riser screening, VIV, workability (weeks not fixed)")],
    ]),
]

W = 1000
LABEL_W = 170
TOP = 64
COL_W = (W - LABEL_W - 10) / len(COLUMNS)
ROW_H = 50
LANE_GAP = 10
FONT = "'Segoe UI',Helvetica,Arial,sans-serif"
INK, MUTED, HAIR, TINT = "#26323a", "#5a6b76", "#d0d7de", "#eef4f8"
FIXED_FILL, FIXED_INK = "#0e7e88", "#ffffff"
SLOT_FILL = "#0b3d5c"
OPEN_STROKE = "#0b3d5c"


def wrap(label, width_px):
    chars = max(10, int(width_px / 6.6))
    return textwrap.wrap(label, chars, break_on_hyphens=False)[:3]


def bar(x, y, w, h, kind, label):
    parts = [f'<g><title>{escape(label)}</title>']
    if kind == "open":
        parts.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="4" '
                     f'fill="#ffffff" stroke="{OPEN_STROKE}" stroke-width="1.5" stroke-dasharray="6 4"/>')
        color = INK
    else:
        fill = FIXED_FILL if kind == "fixed" else SLOT_FILL
        parts.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="4" fill="{fill}"/>')
        color = FIXED_INK
    lines = wrap(label, w - 12)
    line_h = 13
    y0 = y + h / 2 - (len(lines) - 1) * line_h / 2 + 4
    for i, line in enumerate(lines):
        parts.append(f'<text x="{x + w / 2:.1f}" y="{y0 + i * line_h:.1f}" text-anchor="middle" '
                     f'font-size="11.5" fill="{color}">{escape(line)}</text>')
    parts.append('</g>')
    return "".join(parts)


def build_svg():
    body = []
    # Column headers and week bands.
    plot_h = sum(len(rows) * ROW_H + LANE_GAP for _, rows in LANES)
    for i, name in enumerate(COLUMNS):
        x = LABEL_W + i * COL_W
        if 1 <= i <= 4:
            body.append(f'<rect x="{x:.1f}" y="{TOP - 24}" width="{COL_W:.1f}" height="{plot_h + 24}" fill="{TINT}"/>')
        body.append(f'<text x="{x + COL_W / 2:.1f}" y="{TOP - 8}" text-anchor="middle" font-size="12" '
                    f'font-weight="600" fill="{INK}">{escape(name)}</text>')
    body.append(f'<text x="{LABEL_W + 3 * COL_W:.1f}" y="{TOP - 30}" text-anchor="middle" font-size="12" '
                f'fill="{MUTED}">January 2027, weeks starting Monday</text>')
    y = TOP
    for title, rows in LANES:
        lane_h = len(rows) * ROW_H
        body.append(f'<line x1="0" x2="{W}" y1="{y:.1f}" y2="{y:.1f}" stroke="{HAIR}"/>')
        body.append(f'<text x="8" y="{y + lane_h / 2 + 4:.1f}" font-size="13" font-weight="600" '
                    f'fill="{INK}">{escape(title)}</text>')
        for r, row in enumerate(rows):
            for first, last, kind, label in row:
                bx = LABEL_W + first * COL_W + 3
                bw = (last - first + 1) * COL_W - 6
                body.append(bar(bx, y + r * ROW_H + 4, bw, ROW_H - 8, kind, label))
        if title == "Fatigue":
            body.append(f'<text x="{LABEL_W + 3 * COL_W:.1f}" y="{y + ROW_H / 2 + 4:.1f}" text-anchor="middle" '
                        f'font-size="11.5" fill="{MUTED}">No part planned in January</text>')
        y += lane_h + LANE_GAP
    body.append(f'<line x1="0" x2="{W}" y1="{y - LANE_GAP / 2:.1f}" y2="{y - LANE_GAP / 2:.1f}" stroke="{HAIR}"/>')
    # Key.
    ky = y + 14
    body.append(f'<rect x="8" y="{ky}" width="22" height="12" rx="3" fill="{FIXED_FILL}"/>'
                f'<text x="36" y="{ky + 10}" font-size="11.5" fill="{INK}">Week set by the weekly series order (planned)</text>')
    body.append(f'<rect x="330" y="{ky}" width="22" height="12" rx="3" fill="#ffffff" stroke="{OPEN_STROKE}" '
                f'stroke-width="1.5" stroke-dasharray="5 3"/>'
                f'<text x="358" y="{ky + 10}" font-size="11.5" fill="{INK}">Drafted, week not fixed</text>')
    body.append(f'<rect x="520" y="{ky}" width="22" height="12" rx="3" fill="{SLOT_FILL}"/>'
                f'<text x="548" y="{ky + 10}" font-size="11.5" fill="{INK}">* Proposed slot, subject to owner approval</text>')
    height = ky + 24
    desc = ("Swim-lane chart of planned releases. Offshore wind farms: Part 1 proposed for 18 December, "
            "then Parts 2 to 5 one a week in January and Parts 6 to 11 from February; Part 0 drafted, week not fixed. "
            "Fatigue: no part in January; the series page and Governing welds Parts 1 and 2 come with wind Parts 6 and 7 in February. "
            "Megaproject costs: LNG Part 1 and AI data centers Part 1 proposed for 18 December; LNG Parts 2 and 3, "
            "AI data centers Part 2 and the cost series road map drafted for January, weeks not fixed; wind cost walk-throughs from February. "
            "MCP server: article proposed for 18 December; engine move and tool ports planned in January without dates. "
            "Short technical notes: five drafted, weeks not fixed.")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {height:.0f}" role="img" '
            f'aria-labelledby="jan-fig1-title jan-fig1-desc" style="display:block;width:100%;min-width:760px;height:auto" '
            f'font-family="{FONT}"><title id="jan-fig1-title">Figure 1. Planned releases, January 2027</title>'
            f'<desc id="jan-fig1-desc">{escape(desc)}</desc>' + "".join(body) + '</svg>\n')


def main():
    svg = build_svg()
    SVG_OUT.parent.mkdir(parents=True, exist_ok=True)
    SVG_OUT.write_text(svg, encoding="utf-8")
    page = PAGE.read_text(encoding="utf-8")
    new, n = re.subn(r"(<!-- fig1:start -->\n).*?(<!-- fig1:end -->)",
                     lambda m: m.group(1) + svg + m.group(2), page, flags=re.S)
    if n != 1:
        raise SystemExit("fig1 markers not found exactly once in " + str(PAGE))
    PAGE.write_text(new, encoding="utf-8")
    print(f"wrote {SVG_OUT.relative_to(ROOT)} and updated {PAGE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
