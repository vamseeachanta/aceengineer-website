"""Run the Python script published in the VIV screening article (PR #264).

The script must print the article's numbers, and its crossing loop must report
an edge touched at a station once: not missed at a local maximum and not
duplicated at a local minimum (review point of 16 December 2026).
"""
import contextlib
import html
import io
import math
import os
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
ARTICLE = Path(os.environ.get(
    "VIV_ARTICLE",
    ROOT / "content/blog/vortex-induced-vibration-screening-risers-free-spans.html"))


def _script():
    page = ARTICLE.read_text(encoding="utf-8")
    code = re.search(r'aria-label="Python calculation for the riser"><code>(.*?)</code>', page, re.S)
    return html.unescape(code.group(1))


def _run(code, namespace=None):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        exec(compile(code, str(ARTICLE), "exec"), namespace if namespace is not None else {})
    return out.getvalue().splitlines()


def _crossings(profile):
    """Run only the article's crossing block, with vr(n, u) = u."""
    code = _script()
    start = code.index("hits = set()") if "hits = set()" in code else code.index("for (z0, u0)")
    block = code[start:code.index("speeds =")]
    return _run(block, {"profile": profile, "vr": lambda n, u: u})


def test_script_prints_article_numbers():
    lines = _run(_script())
    assert lines[:6] == ["0 15.57 7.64", "50 13.5 6.63", "100 10.38 5.1",
                         "500 5.19 2.55", "1000 3.11 1.53", "1500 1.04 0.51"]
    assert lines[6:8] == ["Mode 10, edge 8 284 m", "Mode 10, edge 4 787 m"]
    assert lines[8:] == ["IL (3, 102)", "CF (2, 36)", "Last mode checked 103"]


def test_edge_touched_at_local_maximum_is_reported_once():
    assert _crossings([(0, 6), (100, 8), (200, 6)]) == ["Mode 10, edge 8 100 m"]


def test_edge_touched_at_local_minimum_is_reported_once():
    assert _crossings([(0, 6), (100, 4), (200, 6)]) == ["Mode 10, edge 4 100 m"]


@pytest.mark.parametrize("profile", [
    [(0, 8), (100, 8)],              # flat segment lying on the edge
    [(0, 6)],                         # single station
    [],                               # empty profile
    [(0, math.nan), (100, 6)],        # NaN speed
])
def test_degenerate_profiles_do_not_crash(profile):
    assert _crossings(profile) == []


def test_reversing_profile_crosses_twice():
    assert _crossings([(0, 6), (100, 10), (200, 6)]) == [
        "Mode 10, edge 8 50 m", "Mode 10, edge 8 150 m"]
