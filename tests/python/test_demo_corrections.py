"""Numerical and interpretation checks for the two published pipeline demos."""

import json
import math
import re
from pathlib import Path

import pytest

DEMOS = Path(__file__).resolve().parents[2] / "content" / "demos"
WALL = (DEMOS / "wall-thickness.html").read_text(encoding="utf-8")
SPAN = (DEMOS / "freespan.html").read_text(encoding="utf-8")


def chart(name):
    args = re.split(rf'Plotly\.newPlot\(\s*"chart-{name}",\s*', WALL)[1]
    decoder = json.JSONDecoder()
    traces, end = decoder.raw_decode(args)
    layout, _ = decoder.raw_decode(args[end:].lstrip(", "))
    return traces, layout


def test_steel_penalty_from_unrounded_propagation_walls():
    (mass, increase), layout = chart("weight_penalty")
    assert mass["x"] == increase["x"] == ['6"', '8"', '10"', '12"', '16"', '20"']
    # Invert the governing propagation checks in digitalmodel 7f6e93b,
    # independently of the demo's wall search and its displayed precision.
    pressure = 1025 * 9.80665 * 500
    for i, diameter in enumerate([0.1683, 0.2191, 0.2731, 0.3239, 0.4064, 0.508]):
        dnv = 0.001 + diameter * (pressure * 1.14 * 1.15 / (35 * 0.96 * 448e6)) ** 0.4
        api = diameter * (pressure / (24 * 0.8 * 448e6)) ** (1 / 2.4)
        steel = math.pi * 7850 * (dnv - api) * (diameter - dnv - api)
        assert mass["y"][i] * 50 == pytest.approx(steel * 50, abs=0.001)
        assert increase["y"][i] == pytest.approx(100 * (dnv - api) / api, abs=0.00001)
    note = WALL.split('class="section correction-note"')[1].split("</div>")[0]
    for text in (note, layout["annotations"][0]["text"]):
        assert '12"' in text and "50 km" in text and "407.39 t" in text


def test_collapse_assumption_and_governing_check():
    assert "assumes a fabrication tolerance deduction" in WALL
    assert "as DNV-OS-F101 requires" not in WALL
    assert "revised propagation buckling factors govern" in WALL


def test_heatmap_identifies_the_selected_wall():
    traces, _ = chart("utilisation_heatmap")
    assert "selected catalogue walls" in WALL
    assert "minimum standard WT" not in WALL
    assert "WT: 14.3 mm" in traces[0]["text"][2][0]
    assert traces[0]["z"][2][0] == pytest.approx(0.268704, abs=1e-6)


def test_both_span_screens_are_needed():
    assert "both the in-line and cross-flow screens" in SPAN
    assert "does not establish design acceptance" in SPAN
    assert "screen decides" not in SPAN and "set by the in-line screen" not in SPAN
    # Coated 8-inch line, pinned, e/D = 1. Cross-flow governs at low current.
    limit = math.sqrt(372.687887 * 0.2251 * (3 / 1.2) / (1.4 * 0.1))
    assert f"{limit:.3f} m" in SPAN and limit < 40


def test_withdrawn_limits_distinguish_frequency_factor_assumptions():
    assert "screening results withdrawn" in SPAN
    assert "what span length is allowable" not in SPAN
    assert SPAN.count("Withdrawn 19 December 2026") == 5
    assert "assumed interpretation" in SPAN
    assert "7.9508 m" in SPAN and "7.2006 m" in SPAN
    assert "γ_f = 1.20" in SPAN and "γ_IL = 1.4" in SPAN


def test_historical_onset_labels_include_gap_adjustment():
    # digitalmodel 7f6e93b, PL-0017 lies below the adjusted in-line onset.
    assert "e/D = 0.5 the thresholds were 1.25 and 3.75" in SPAN
    assert "1.0 &le; V<sub>R</sub> &lt; 3.0" not in SPAN
