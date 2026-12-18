"""Render a 1280 x 720 Deckhand Chronicles cover graphic (LinkedIn edition cover).

Usage: uv run python .planning/dhc1/tools/make_cover.py <spec.json> <out.png>

spec.json keys: kicker (series line), title, subtitle, motif (wave, bars, grid,
wind, plant, racks, calc, list, vessel), facts (optional list of up to 3 short strings).
House colours from the LinkedIn kit: navy #0b3d5c ground, teal #2BB2A6 rule,
teal-lift #3FC4B8 text on navy. Wordmark: "Ace" white, "Engineer" teal.
Rendered with system Google Chrome through Playwright (shot.js); no new dependencies.
"""
import html
import json
import os
import pathlib
import subprocess
import sys
import tempfile

NAVY, TEAL, LIFT = "#0b3d5c", "#2BB2A6", "#3FC4B8"
FONT = '"Segoe UI",Helvetica,Arial,sans-serif'

MOTIFS = {
    "wave": '<path d="M0 150 C 60 90, 120 90, 180 150 S 300 210, 360 150 S 480 90, 540 150" stroke="{t}" stroke-width="6" fill="none"/>'
            '<path d="M0 200 C 60 160, 120 160, 180 200 S 300 240, 360 200 S 480 160, 540 200" stroke="{l}" stroke-width="3" fill="none" opacity=".6"/>'
            '<line x1="0" y1="120" x2="540" y2="120" stroke="#ffffff" stroke-dasharray="10 8" stroke-width="2" opacity=".7"/>',
    "bars": ''.join(f'<rect x="{20+i*52}" y="{260-h}" width="34" height="{h}" fill="{{t}}" opacity="{.55+0.04*i:.2f}"/>'
                    for i, h in enumerate([120, 95, 80, 105, 110, 102, 130, 108, 104, 98]))
            + '<line x1="0" y1="262" x2="540" y2="262" stroke="#ffffff" stroke-width="2"/>',
    "grid": ''.join(f'<rect x="{30+c*48}" y="{30+r*48}" width="42" height="42" fill="{{t}}" opacity="{[.25,.45,.7,.95,.55][(r*3+c)%5]}"/>'
                    for r in range(5) for c in range(10)),
    "wind": ''.join(f'<g transform="translate({x},{y})"><line x1="0" y1="0" x2="0" y2="{h}" stroke="#ffffff" stroke-width="5"/>'
                    f'<g stroke="{{t}}" stroke-width="5" stroke-linecap="round"><line x1="0" y1="0" x2="0" y2="-{b}"/>'
                    f'<line x1="0" y1="0" x2="{b*0.87:.0f}" y2="{b*0.5:.0f}"/><line x1="0" y1="0" x2="-{b*0.87:.0f}" y2="{b*0.5:.0f}"/></g></g>'
                    for x, y, h, b in [(90, 110, 170, 70), (260, 130, 150, 60), (420, 150, 130, 50)])
            + '<path d="M0 285 C 90 265, 180 300, 270 280 S 450 265, 540 285" stroke="{l}" stroke-width="4" fill="none"/>',
    "plant": '<g fill="none" stroke="{t}" stroke-width="5"><ellipse cx="110" cy="200" rx="80" ry="22"/><path d="M30 200 v-80 a80 22 0 0 1 160 0 v80"/>'
             '<ellipse cx="300" cy="200" rx="80" ry="22"/><path d="M220 200 v-80 a80 22 0 0 1 160 0 v80"/>'
             '<path d="M420 230 v-170 M460 230 v-130 M500 230 v-150" stroke="#ffffff"/></g>'
             '<line x1="0" y1="232" x2="540" y2="232" stroke="#ffffff" stroke-width="3"/>',
    "racks": ''.join(f'<g transform="translate({20+i*130},40)"><rect width="110" height="220" fill="none" stroke="#ffffff" stroke-width="3"/>'
                     + ''.join(f'<rect x="10" y="{12+j*26}" width="90" height="18" fill="{{t}}" opacity="{.4+.07*j:.2f}"/>' for j in range(8))
                     + '</g>' for i in range(4)),
    "calc": '<g font-family="Consolas,Menlo,monospace" font-size="26" fill="#ffffff">'
            '<text x="10" y="70">tools/call  mooring_catenary</text>'
            '<text x="10" y="120" fill="{l}">H = 981 kN, z = 100 m</text>'
            '<text x="10" y="170" fill="{l}">T = 1,962 kN at 60.0°</text>'
            '<text x="10" y="220">tools/call  pipe_burst</text>'
            '<text x="10" y="270" fill="{l}">p_b = 35.97 MPa</text></g>',
    "list": ''.join(f'<g transform="translate(10,{40+i*60})"><rect width="26" height="26" rx="4" fill="{{t}}"/>'
                    f'<rect x="44" y="6" width="{w}" height="14" rx="7" fill="#ffffff" opacity=".85"/></g>'
                    for i, w in enumerate([420, 360, 460, 300, 400])),
    "vessel": '<g fill="none" stroke="#ffffff" stroke-width="5"><path d="M60 140 h420 v40 a20 20 0 0 1 -20 20 h-380 a20 20 0 0 1 -20 -20 z"/>'
              '<path d="M60 230 h420" stroke="{t}"/></g>'
              + ''.join(f'<ellipse cx="{cx}" cy="160" rx="{rx}" ry="12" fill="{{t}}" opacity=".85"/>' for cx, rx in [(150, 40), (260, 25), (360, 55), (440, 18)]),
}


def render(spec, out):
    motif = MOTIFS[spec.get("motif", "grid")].replace("{t}", TEAL).replace("{l}", LIFT)
    facts = "".join(f"<li>{html.escape(f)}</li>" for f in spec.get("facts", [])[:3])
    page = f"""<!doctype html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;width:1280px;height:720px;overflow:hidden;background:{NAVY};font-family:"Segoe UI",Helvetica,Arial,sans-serif;color:#fff}}
.k{{position:absolute;left:72px;top:56px;font:600 24px/1.2 {FONT};color:{LIFT};letter-spacing:.02em}}
.r{{position:absolute;left:72px;top:98px;width:120px;height:6px;background:{TEAL}}}
h1{{position:absolute;left:72px;top:122px;width:{'600' if spec.get('motif') else '1130'}px;margin:0;font:700 48px/1.12 {FONT}}}
.s{{position:absolute;left:72px;top:{spec.get('subtitle_top', 440)}px;width:600px;font:400 27px/1.3 {FONT};color:#dbeef0}}
ul{{position:absolute;left:72px;top:{spec.get('facts_top', 500)}px;width:640px;margin:0;padding:0 0 0 24px;font:400 21px/1.35 {FONT};color:#ffffff}}
.m{{position:absolute;right:56px;top:150px;width:540px;height:320px}}
.f{{position:absolute;left:72px;right:72px;top:610px;display:flex;justify-content:space-between;align-items:baseline;border-top:2px solid {TEAL};padding-top:18px}}
.w{{font:700 34px {FONT}}} .w b{{color:{TEAL}}} .t{{font:italic 400 24px {FONT};color:{LIFT}}}
</style></head><body>
<div class="k">{html.escape(spec['kicker'])}</div><div class="r"></div>
<h1>{html.escape(spec['title'])}</h1>
<div class="s">{html.escape(spec.get('subtitle', ''))}</div>
<ul>{facts}</ul>
<svg class="m" viewBox="0 0 540 320" xmlns="http://www.w3.org/2000/svg">{motif}</svg>
<div class="f"><span class="w">Ace<b>Engineer</b></span><span class="t">Make engineering enjoyable again</span></div>
</body></html>"""
    with tempfile.TemporaryDirectory() as tmp:
        src = pathlib.Path(tmp) / "cover.html"
        src.write_text(page, encoding="utf-8")
        tools = pathlib.Path(__file__).resolve().parent
        env = dict(os.environ, NODE_PATH=os.environ.get("NODE_PATH", str(tools.parents[2] / "node_modules")))
        subprocess.run(["node", str(tools / "shot.js"), str(src), str(pathlib.Path(out).resolve())],
                       check=True, capture_output=True, timeout=90, env=env)
    pathlib.Path(out).with_suffix(".html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    render(json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")), sys.argv[2])
