"""Run the Python script published in the VIV screening article (PR #264).

The script must print the article's numbers, and its crossing loop must report
an edge touched at a station once: not missed at a local maximum and not
duplicated at a local minimum (review point of 16 December 2026). Round 3
(30 December 2026): the script uses the current digitalmodel bands and refuses
stations that are not finite Python numbers.
"""
import contextlib
import datetime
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
    # Current digitalmodel bands (PR #264 round 3): CF 3 to 16, IL 1.0 to 4.5.
    assert lines[6:7] == ["Mode 10, edge 3 1028 m"]
    assert lines[7:] == ["IL (3, 102)", "CF (1, 46)", "Last mode checked 103"]


def _run_with_profile(profile):
    """Run the whole script with its profile replaced by ``profile``."""
    code = _script()
    start = code.index("profile = [")
    end = code.index("]\n", start) + 1
    return _run(code[:start] + "profile = __profile__" + code[end:], {"__profile__": profile})


@pytest.mark.parametrize("profile", [
    [],                                    # empty profile
    [(0, 1.5), (100, math.nan)],           # NaN speed, also after an edge station
    [(math.nan, 1.5), (100, 1.0)],         # NaN depth
    [(0, math.inf), (100, 1.0)],           # infinite speed
    [(0, None), (100, 1.0)],               # missing speed
    [(0, True), (100, 1.0)],               # boolean speed
    [(0, 1.5 + 0j), (100, 1.0)],           # complex speed
    [(0, "1.5"), (100, 1.0)],              # text speed
    [(0, datetime.timedelta(1)), (100, 1.0)],
    [(datetime.datetime(2026, 1, 1), 1.5), (100, 1.0)],
    [(0, -0.1), (100, 1.0)],               # negative speed
])
def test_script_refuses_bad_stations(profile):
    with pytest.raises(ValueError, match="profile is empty|bad station"):
        _run_with_profile(profile)


def test_script_refuses_numpy_values():
    np = pytest.importorskip("numpy")
    for value in (np.float64("nan"), np.True_, np.int32(1), np.timedelta64(1, "s")):
        with pytest.raises(ValueError, match="bad station"):
            _run_with_profile([(0, value), (100, 1.0)])


def test_script_accepts_integer_stations():
    lines = _run_with_profile([(0, 1), (1500, 0)])
    assert lines[-1].startswith("Last mode checked")


def test_edge_touched_at_local_maximum_is_reported_once():
    assert _crossings([(0, 14), (100, 16), (200, 14)]) == ["Mode 10, edge 16 100 m"]


def test_edge_touched_at_local_minimum_is_reported_once():
    assert _crossings([(0, 6), (100, 3), (200, 6)]) == ["Mode 10, edge 3 100 m"]


@pytest.mark.parametrize("profile", [
    [(0, 16), (100, 16)],            # flat segment lying on the edge
    [(0, 6)],                         # single station
    [],                               # empty profile
    [(0, math.nan), (100, 6)],        # NaN speed
])
def test_degenerate_profiles_do_not_crash(profile):
    assert _crossings(profile) == []


def test_reversing_profile_crosses_twice():
    assert _crossings([(0, 14), (100, 18), (200, 14)]) == [
        "Mode 10, edge 16 50 m", "Mode 10, edge 16 150 m"]
