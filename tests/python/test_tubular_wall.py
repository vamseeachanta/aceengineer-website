"""Independent section checks in mm, MPa and N. No engine needed in website CI."""

from math import hypot, inf, log, pi, sqrt
from pathlib import Path

import pytest
import yaml


ROOT = Path(__file__).resolve().parents[2]
DRAFT = ROOT / "content/blog/drafts/tubular-wall-thickness.md"
TEXT = DRAFT.read_text(encoding="utf-8")


def rows(block):
    table = TEXT.split(f"<!-- {block} -->")[1].split(f"<!-- /{block} -->")[0]
    return [line.strip("|").strip().split(" | ") for line in table.strip().splitlines()[2:]]


def test_unpublished_article():
    metadata = yaml.safe_load(TEXT.split("---", 2)[1])
    assert metadata["draft"] is True
    assert TEXT.rsplit("\n## ", 1)[1].startswith("Continual improvement\n")
    assert not list((ROOT / "dist").rglob(f"{DRAFT.stem}*"))


def hand_check(wall, pressure=24, external=14, tension=2.8, loss=2, mill=0.1, sy=450):
    """Use the public Orcina interaction forms linked in the article."""
    t = wall * (1 - mill) - loss
    area = pi / 4 * (300**2 - (300 - 2 * t)**2)
    elastic = 414000 / (1 - 0.3**2) * (t / 300)**3
    plastic = sy * t / 150
    burst = 0.45 * (sy + 540) * log(300 / (300 - 2*t))
    pull = tension * 1e6 / (sy * area)
    api = (
        pressure / (0.8 * burst),
        external * hypot(1 / elastic, 1 / plastic) / 0.6,
        pull / 0.8,
        pull / sqrt(0.8**2 - (pressure / burst)**2) if pressure < 0.8 * burst else inf,
    )

    # F101 collapse cubic at 0.5% ovality. Check the sign at the demanded
    # pressure instead of solving for the root as digitalmodel does.
    pp = 0.96 * plastic

    def residual(p):
        return (elastic - p) * (pp**2 - p**2) - p * pp * elastic * 1.5 / t

    gamma = 1.15 * 1.14
    demand = gamma * external
    collapse_ok = demand < min(elastic, pp) and residual(demand) >= 0
    pb = 4 * t * 0.96 * min(sy, 540 / 1.15) / (sqrt(3) * (300 - t))
    ratio = pressure / pb

    def axial(r):
        # All trial sections in the hand calculation have 15 <= D/t <= 60.
        assert 15 <= 300 / t <= 60
        beta = (0.4 + 2 * r / sqrt(3)) * (60 - 300 / t) / 45
        return pull / (0.96 * min(1.2, 1 + beta * (540 / sy - 1)))

    dnv = (ratio * 1.15 * 1.138, (gamma * axial(0)**2)**2, gamma * axial(ratio)**2 + ratio**2)
    return api, dnv, collapse_ok, residual


def test_section_indices_and_reduced_tension():
    checks = rows("checks")
    assert [row[0] for row in checks] == ["API", "API", "DNV", "DNV"]
    for label, nominal, remaining, *values in checks:
        wall = float(nominal)
        assert float(remaining) == pytest.approx(wall * 0.9 - 2)
        api, dnv, _, residual = hand_check(wall)
        burst, collapse, pull, combined = map(float, values)
        if label == "API":
            assert [burst, collapse, pull, combined] == pytest.approx(api, abs=0.0005)
            assert f"{2.8 / api[3]:.3f} MN" in TEXT
        else:
            assert [burst, pull, combined] == pytest.approx(dnv, abs=0.0005)
            # The interval implied by rounding must bracket the physical root.
            for sign in (-1, 1):
                p = 1.15 * 1.14 * 14 / sqrt(collapse + sign * 0.0005)
                assert sign * residual(p) > 0


def test_first_passing_walls_for_each_change():
    cases = [
        {}, dict(pressure=30), dict(external=20), dict(tension=3.5),
        dict(loss=3), dict(mill=0.125), dict(sy=400),
    ]
    for (_, a, d, larger), case in zip(rows("sensitivity"), cases, strict=True):
        first_api = first_dnv = None
        for wall in range(10, 26):
            api, dnv, collapse_ok, _ = hand_check(wall, **case)
            # API Method 1 unity boundary written as a vector length.
            if first_api is None and max(api[1], hypot(api[0], api[2])) <= 1:
                first_api = wall
            if first_dnv is None and collapse_ok and max(dnv) <= 1:
                first_dnv = wall
            if first_api and first_dnv:
                break
        assert float(a) == first_api
        assert float(d) == first_dnv
        assert float(larger) == max(first_api, first_dnv)
