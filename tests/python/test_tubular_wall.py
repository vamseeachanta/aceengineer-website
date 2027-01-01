"""Hand check of the riser wall article in mm, MPa, N and kg. No engine or tool needed in website CI.

The formulas are written out here from the equations the tools state in their replies, so the test
checks the page, the stored tool replies and the engine record against arithmetic of its own.
"""

import importlib.util
import json
import re
from datetime import datetime, timedelta
from math import log, pi, sqrt
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "content/blog/riser-wall-thickness-pressure-and-tension.html"
FIXTURES = ROOT / "tests/js/fixtures/articles/riser-wall"
TEXT = PAGE.read_text(encoding="utf-8")
ENGINE = json.loads((FIXTURES / "engine.json").read_text(encoding="utf-8"))

D = 273.05            # mm
SMYS, SMTS = 448.16, 530.9
E, NU = 207000.0, 0.3
P_DESIGN, F_D = 34.5, 0.75
G, G0 = 9.81, 9.80665
LENGTH = DEPTH = 1400.0
CANDIDATES_IN = (0.450, 0.495, 0.545, 0.595, 0.650, 0.700, 0.750, 0.797)


def ring(od, wall):
    return pi / 4 * (od**2 - (od - 2 * wall) ** 2)


def hand(nominal_in, allowance=1.0, tf=1.4):
    nominal = nominal_in * 25.4
    t = nominal - allowance
    # Submerged weight per metre (m2 and kg/m3), casing at its nominal wall plus the tubing.
    od, tub_od, tub_wt = D / 1000, 0.1143, 0.00688
    steel = ring(od, nominal / 1000) + ring(tub_od, tub_wt)
    contents = pi / 4 * (od - 2 * nominal / 1000) ** 2 - ring(tub_od, tub_wt)
    w = G0 * (7850 * steel + 800 * contents - 1025 * pi / 4 * od**2)
    top = tf * w * LENGTH / 1000  # kN
    p_b = (0.45 * (SMYS + SMTS) * log(D / (D - 2 * t)) if D / t <= 15
           else 0.90 * (SMYS + SMTS) * t / (D - t))
    burst = P_DESIGN / (0.80 * F_D * p_b)
    p_y = 2 * SMYS * t / D
    p_e = 2 * E * (t / D) ** 3 / (1 - NU**2)
    p_c = p_y * p_e / sqrt(p_y**2 + p_e**2)
    collapse = (1025 * G * DEPTH / 1e6) / (0.7 * p_c)
    t_y = SMYS * pi * (D - t) * t / 1000  # kN
    combined = sqrt((P_DESIGN / p_b) ** 2 + (top / t_y) ** 2) / 0.90
    return {"w": w, "top": top, "p_b": p_b, "burst": burst, "p_c": p_c, "collapse": collapse,
            "t_y": t_y, "combined": combined, "allowed": 0.80 * F_D * p_b}


def fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def visible(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))


def test_hand_check_matches_stored_tool_replies():
    h = hand(0.750)
    assert fixture("1_ttr_static_screen")["result"]["submerged_weight_n_per_m"] == pytest.approx(h["w"], rel=1e-9)
    assert fixture("1_ttr_static_screen")["result"]["top_tension_n"] / 1000 == pytest.approx(h["top"], rel=1e-9)
    burst = fixture("2_pipe_burst")["result"]
    assert burst["burst_pressure_mpa"] == pytest.approx(h["p_b"], rel=1e-9)
    assert burst["utilisation"] == pytest.approx(h["burst"], rel=1e-9)
    assert fixture("2b_pipe_burst_thinner")["result"]["utilisation"] == pytest.approx(hand(0.700)["burst"], rel=1e-9)
    collapse = fixture("3_pipe_collapse")["result"]
    assert collapse["collapse_pressure_mpa"] == pytest.approx(h["p_c"], rel=1e-9)
    assert collapse["utilisation"] == pytest.approx(h["collapse"], rel=1e-9)
    combined = fixture("4_pipe_combined_loading")["result"]
    # The call carries the top tension rounded to 0.01 kN.
    assert combined["utilisation"] == pytest.approx(h["combined"], rel=1e-6)
    assert combined["yield_tension_kn"] == pytest.approx(h["t_y"], rel=1e-9)


@pytest.mark.parametrize("nominal_in", CANDIDATES_IN)
def test_engine_record_matches_hand_check(nominal_in):
    row = next(r for r in ENGINE["rows"] if r["nominal_in"] == nominal_in)
    h = hand(nominal_in)
    for key, mine in (("burst", "burst"), ("collapse", "collapse"), ("combined", "combined"),
                      ("top_tension_kn", "top"), ("burst_pressure_mpa", "p_b")):
        assert row[key] == pytest.approx(h[mine], rel=1e-9), key


def test_selection_and_page_numbers():
    walls = [w for w in CANDIDATES_IN if max(hand(w)[k] for k in ("burst", "collapse", "combined")) <= 1]
    assert walls[0] == ENGINE["first_pass_in"] == 0.700
    assert ENGINE["next_in"] == 0.750
    # 10 % mill under-tolerance on top of the 1.0 mm allowance.
    tol = next(w for w in CANDIDATES_IN
               if max(hand(w, allowance=w * 25.4 * 0.10 + 1.0)[k] for k in ("burst", "collapse", "combined")) <= 1)
    assert tol == ENGINE["first_pass_with_10pct_tolerance_in"] == 0.797
    text = visible(TEXT)
    h, thin = hand(0.750), hand(0.700)
    for shown in (f"{h['burst']:.3f}", f"{h['collapse']:.3f}", f"{h['combined']:.3f}", f"{thin['burst']:.3f}",
                  f"{h['p_b']:.2f} MPa", f"{h['p_c']:.2f} MPa", f"{h['top']:,.1f} kN", f"{h['w']:,.1f} N/m",
                  f"{thin['allowed']:.2f} MPa", f"{h['allowed']:.1f} MPa"):
        assert shown in text, shown
    # Margin of the first passing wall: pressure increase and wall loss to reach a utilisation of 1.
    assert f"{(1 / thin['burst'] - 1) * 100:.2f} %" in text
    lo, hi = 15.0, 16.78
    for _ in range(80):
        mid = (lo + hi) / 2
        p_b = 0.90 * (SMYS + SMTS) * mid / (D - mid)
        lo, hi = (mid, hi) if P_DESIGN / (0.60 * p_b) > 1 else (lo, mid)
    assert f"{16.78 - hi:.3f} mm" in text


def test_page_structure():
    assert TEXT.count("<h1") == 1
    for kind, count in (("Table", 8), ("Figure", 3)):
        for i in range(1, count + 1):
            assert f"{kind} {i}." in TEXT, f"{kind} {i} caption"
    refs = set(re.findall(r'id="ref-(\d+)"', TEXT))
    cited = set(re.findall(r'href="#ref-(\d+)"', TEXT))
    assert cited == refs
    tail = TEXT.split('<h2 id="improve">')[1]
    assert tail.startswith("Continual improvement</h2>")
    assert "Screening result. Verify with a qualified engineer before use." in TEXT
    assert "A qualified engineer checks it" in TEXT
    # Article standard order: summary, what you can do, the tool, trust, Deckhand, folds, limits.
    order = ['id="summary"', 'id="here"', 'id="tool"', 'id="figure-1"', 'id="use"', 'id="trust"', 'id="deckhand"',
             'id="method"', "<details", 'id="limits"', 'id="improve"']
    positions = [TEXT.index(k) for k in order]
    assert positions == sorted(positions)


def test_hand_check_prints_the_corrected_area_and_yield_pressure():
    t = 18.05
    displaced = pi / 4 * 0.27305**2
    p_y = 2 * SMYS * t / D
    assert f"{displaced:.6f}" == "0.058556"
    assert f"{p_y:.3f}" == "59.251"
    table = TEXT.split("Table 6. Hand check")[1].split("</table>")[0]
    assert table.count("0.058556") == 2 and "0.058557" not in TEXT
    assert table.count("59.251") == 2 and "59.252" not in TEXT


def article_words(html_text):
    body = html_text.split('<article id="article">')[1].split("</article>")[0]
    body = re.sub(r"<(svg|script|style)\b.*?</\1>", " ", body, flags=re.S)
    return [w for w in visible(body).split() if re.search(r"\w", w)]


def test_word_count_metadata_fits_the_text():
    stated = int(re.search(r'"wordCount": "(\d+)"', TEXT).group(1))
    assert stated == len(article_words(TEXT))


def test_main_text_above_the_folds_is_short():
    main = TEXT.split("<h1")[1].split('<h2 id="method">')[0]
    for block in ("figure", "table", "form", "svg"):
        main = re.sub(rf"<{block}\b.*?</{block}>", " ", main, flags=re.S)
    words = [w for w in visible(main).split() if re.search(r"\w", w)]
    assert len(words) <= 720, len(words)


def test_generated_blocks_without_engine_are_current():
    spec = importlib.util.spec_from_file_location("riser_wall_page", ROOT / "scripts/articles/riser_wall_page.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.render(TEXT, module.rows()) == TEXT


@pytest.fixture
def generator():
    pytest.importorskip("digitalmodel")
    from scripts.articles import tubular_wall
    return tubular_wall


@pytest.mark.parametrize("key,label", [
    ("burst", "burst"), ("collapse", "collapse"), ("combined", "pressure + tension"),
])
def test_candidate_verdict_fails_the_named_invalid_check(generator, key, label):
    res = fixture("engine")
    row = next(r for r in res["rows"] if r["nominal_in"] == 0.750)
    for bad in (float("nan"), float("-inf"), float("inf"), -0.1):
        row[key] = bad
        line = next(s for s in generator.table_candidates(res).splitlines() if "<td>0.750</td>" in s)
        assert f">fails {label}</td>" in line
        assert ">invalid</td>" in line


def test_candidate_verdict_uses_the_unrounded_inclusive_limit(generator):
    import numpy as np

    res = fixture("engine")
    row = res["rows"][-1]
    res["rows"] = [row]
    row.update(burst=np.int32(1), collapse=np.float32(1), combined=1, top_tension_kn=np.int32(2100))
    assert ">passes</td>" in generator.table_candidates(res)
    row["combined"] = 1.0000000001
    assert ">fails pressure + tension</td>" in generator.table_candidates(res)


def test_candidate_table_refuses_invalid_scalars_and_missing_columns(generator):
    import numpy as np

    bad_values = (True, False, np.bool_(True), np.ma.masked, np.ma.array(1, mask=True), None,
                  timedelta(days=1), np.timedelta64(1, "ns"), datetime(2026, 1, 1), np.datetime64("2026-01-01"),
                  1 + 0j, np.complex64(1), "", "bad", "1")
    for key in ("nominal_in", "nominal_mm", "checked_mm", "top_tension_kn", "largest_design_mpa",
                "burst", "collapse", "combined", "first_pass_in", "next_in"):
        res = fixture("engine")
        target = res if key in ("first_pass_in", "next_in") else res["rows"][-1]
        for bad in bad_values:
            target[key] = bad
            with pytest.raises(TypeError, match=key):
                generator.table_candidates(res)
        if key not in ("burst", "collapse", "combined"):
            target[key] = float("nan")
            with pytest.raises(ValueError, match=key):
                generator.table_candidates(res)
    res = fixture("engine")
    for row in res["rows"]:
        del row["burst"]
    with pytest.raises(KeyError, match="burst"):
        generator.table_candidates(res)
    with pytest.raises(ValueError, match="rows"):
        generator.table_candidates({**res, "rows": []})


def test_wall_figure_refuses_invalid_coordinates(generator):
    res = fixture("engine")
    for key in ("burst", "collapse", "combined", "nominal_in", "nominal_mm", "first_pass_in", "next_in"):
        target = res if key in ("first_pass_in", "next_in") else res["rows"][0]
        original = target[key]
        target[key] = float("nan")
        with pytest.raises(ValueError, match=key):
            generator.figure_walls(res)
        target[key] = original
    res["methods"]["0.75"]["api_2rd"]["burst"] = float("nan")
    with pytest.raises(ValueError, match="burst"):
        generator.figure_walls(res)


@pytest.mark.skipif(importlib.util.find_spec("digitalmodel") is None, reason="digitalmodel not on the path")
def test_generator_is_current():
    spec = importlib.util.spec_from_file_location("tubular_wall", ROOT / "scripts/articles/tubular_wall.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    res = module.results()
    assert module.render(TEXT, res) == TEXT


def test_executive_summary_is_at_most_120_words():
    summary = TEXT.split('<h2 id="summary">Summary</h2>')[1].split('<p class="notice">')[0]
    assert len(visible(summary).split()) <= 120
