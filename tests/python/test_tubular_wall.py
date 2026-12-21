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
    assert [float(row[1]) for row in checks] == [16, 17, 14, 15]
    for label, nominal, remaining, *values in checks:
        wall = float(nominal)
        assert float(remaining) == pytest.approx(wall * 0.9 - 2)
        api, dnv, _, residual = hand_check(wall)
        burst, collapse, pull, combined = map(float, values)
        if label == "API":
            assert [burst, collapse, pull, combined] == pytest.approx(api, abs=0.0005)
            assert f"{2.8 / api[3]:.3f} MN" in TEXT
            assert f"{hypot(api[0], api[2]):.3f} at {nominal} mm" in TEXT
        else:
            assert [burst, pull, combined] == pytest.approx(dnv, abs=0.0005)
            # The interval implied by rounding must bracket the physical root.
            for sign in (-1, 1):
                p = 1.15 * 1.14 * 14 / sqrt(collapse + sign * 0.0005)
                assert sign * residual(p) > 0


def test_worked_pull_and_summary():
    # Mean circumference times metal thickness, using MPa and mm.
    t = 16 * 0.9 - 2
    yield_mn = pi * (300 - t) * t * 450 / 1e6
    burst = -0.45 * (450 + 540) * log(1 - 2 * t / 300)
    fraction = sqrt(0.8**2 - (24 / burst)**2)
    assert f"yield pull is {yield_mn:.3f} MN" in TEXT
    assert f"burst pressure is {burst:.3f} MPa" in TEXT
    assert f"√(0.80² − (24/{burst:.3f})²) ≈ {fraction:.4f}" in TEXT
    ratio = 2.8 / (yield_mn * fraction)
    assert f"2.8 / {yield_mn * fraction:.3f} ≈ {ratio:.3f}" in TEXT
    decision = TEXT.split("<!-- decision -->")[1].split("<!-- /decision -->")[0]
    assert "17.000 mm and the DNV F201 model at 15.000 mm, a spread of 2.000 mm" in decision
    assert f"pull-to-capacity ratio to {ratio:.3f}" in decision
    assert f"down to {hand_check(17)[0][3]:.3f}" in decision


def test_dnv_reference_factors_and_collapse_pressures():
    # Under OS-F201 (Keprate, Tables 6.6 and 6.7), use the same normal
    # safety class factor for burst as for combined loading.
    alternate = []
    for wall, pc in [(14, 17.613), (15, 21.762)]:
        _, dnv, collapse_ok, residual = hand_check(wall)
        alternate.append(dnv[0] * 1.14 / 1.138)
        assert alternate[-1] < 1
        assert collapse_ok == (wall == 15)
        # Check the rounded pressure directly against the cubic as well
        # as checking the independently rounded indices in Table 1.
        assert residual(pc - 0.0005) > 0 > residual(pc + 0.0005)
    assert "17.613 and 21.762 MPa" in TEXT
    assert f"**{alternate[0]:.3f} and {alternate[1]:.3f}**" in TEXT


def test_first_passing_walls_for_each_change():
    cases = [
        ("Base case", {}),
        ("Operating overpressure from 24 to 30 MPa", dict(pressure=30)),
        ("Drained external pressure from 14 to 20 MPa", dict(external=20)),
        ("Effective tension from 2.8 to 3.5 MN", dict(tension=3.5)),
        ("Wall loss from 2.000 to 3.000 mm", dict(loss=3)),
        ("Mill under-tolerance from 10.0% to 12.5%", dict(mill=0.125)),
        ("Yield strength from 450 to 400 MPa", dict(sy=400)),
    ]
    for row, (label, case) in zip(rows("sensitivity"), cases, strict=True):
        printed, a, d, larger = row
        assert printed == label
        first_api = first_dnv = None
        for wall in range(10, 26):
            api, dnv, collapse_ok, _ = hand_check(wall, **case)
            # API Method 1 unity boundary written as a vector length.
            if first_api is None and max(api[1], hypot(api[0], api[2])) <= 1:
                first_api = wall
            if first_dnv is None and collapse_ok and max(dnv) <= 1:
                first_dnv = wall
            if first_api and first_dnv:
                # Confirm both still pass at the larger of the two minima.
                assert collapse_ok and max(*api, *dnv) <= 1
                break
        assert float(a) == first_api
        assert float(d) == first_dnv
        assert float(larger) == max(first_api, first_dnv)
        # Check the stated reason for rejecting the preceding API wall.
        prior = hand_check(first_api - 1, **case)[0]
        if "external" in case:
            assert prior[3] <= 1 < prior[1]
        elif "pressure" in case or "tension" in case or not case:
            assert max(prior[:3]) <= 1 < prior[3]
