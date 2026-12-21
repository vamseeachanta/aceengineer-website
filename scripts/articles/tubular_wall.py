"""Regenerate the January draft with Python 3.12 and digitalmodel on PYTHONPATH."""

import argparse
from dataclasses import dataclass, replace
from pathlib import Path

from digitalmodel.structural.analysis.wall_thickness import (
    DesignFactors, DesignLoads, PipeGeometry, PipeMaterial,
)
from digitalmodel.structural.analysis.wall_thickness_codes import (
    ApiStd2rdStrategy, DnvStF201Strategy,
)

DRAFT = Path(__file__).resolve().parents[2] / "content/blog/drafts/tubular-wall-thickness.md"
WALLS = range(10, 26)  # Trial nominal walls in mm, not a catalogue.
API = ApiStd2rdStrategy()
DNV = DnvStF201Strategy()


@dataclass(frozen=True)
class Case:
    pressure: float = 24  # MPa above ambient
    external: float = 14  # MPa with the bore drained
    tension: float = 2.8  # MN
    loss: float = 2  # mm
    tolerance: float = 0.10
    yield_mpa: float = 450


BASE = Case()


def section(nominal, case):
    # Apply the same lower-bound section once, including for the API strategy
    # which reads wall_thickness directly. No further deductions in t1 or t2.
    remaining = nominal * (1 - case.tolerance) - case.loss
    pipe = PipeGeometry(0.300, remaining / 1000, fabrication_tolerance=0)
    steel = PipeMaterial("illustrative", case.yield_mpa * 1e6, 540e6)
    return pipe, steel


def check(strategy, nominal, case):
    pipe, steel = section(nominal, case)

    def run(internal=0, external=0, tension=0):
        loads = DesignLoads(internal * 1e6, external * 1e6, effective_tension=tension * 1e6)
        return strategy.run_checks(pipe, steel, loads, DesignFactors())

    operating = run(internal=case.pressure, tension=case.tension)
    drained = run(external=case.external)
    pull = run(tension=case.tension)
    # F201 has no separate collapse result. At zero mechanical load its
    # external interaction reduces to the squared factored pressure ratio.
    return (
        operating["burst" if strategy is API else "pressure_containment"][0],
        drained["collapse" if strategy is API else "combined"][0],
        pull["combined"][0],
        operating["combined"][0],
    )


def size(strategy, case):
    for wall in WALLS:
        if all(value <= 1 for value in check(strategy, wall, case)):
            return wall
    raise ValueError(f"No trial wall passes for {strategy.code_name} and {case}")


def blocks():
    api, dnv = (size(s, BASE) for s in (API, DNV))
    previous = api - WALLS.step
    failed = check(API, previous, BASE)
    passed = check(API, api, BASE)
    dnv_rejected = check(DNV, dnv - WALLS.step, BASE)
    if not (api > dnv and max(failed[:3]) <= 1 < failed[3] and dnv_rejected[1] > 1):
        raise ValueError("Review the article conclusion before regenerating")
    yield "decision", (
        f"**Carry {api:.3f} mm nominal wall into detailed design** if both riser screens "
        f"must pass. The API STD 2RD model first passes at {api:.3f} mm and the DNV F201 model at "
        f"{dnv:.3f} mm, a spread of {api - dnv:.3f} mm. At {previous:.3f} mm, burst, "
        f"collapse and a pull at zero pressure each pass. With {BASE.pressure} MPa "
        f"internal overpressure, the same {BASE.tension} MN pull takes the API "
        f"pull-to-capacity ratio to {failed[3]:.3f}, above the limit of 1.000. "
        f"The next wall brings it down to {passed[3]:.3f}."
    )

    pipe, steel = section(previous, BASE)
    yield "inputs", (
        f"- **Section.** A seamless tube has a {pipe.outer_diameter * 1000:g} mm outside "
        f"diameter. Trial nominal walls run from {WALLS[0]:.3f} to {WALLS[-1]:.3f} mm "
        f"in {WALLS.step:.3f} mm steps. Availability at these sizes is not established.\n"
        f"- **Material.** Minimum yield and tensile strengths are {steel.smys / 1e6:g} "
        f"and {steel.smts / 1e6:g} MPa. Young’s modulus is {steel.youngs_modulus / 1e9:g} GPa "
        f"and Poisson’s ratio is {steel.poissons_ratio:.2f}. Temperature derating is zero.\n"
        f"- **Operation.** Internal pressure exceeds external pressure by {BASE.pressure} MPa. "
        f"The input is that difference, with outside pressure set to zero. Effective tension "
        f"is {BASE.tension} MN. A separate pull at zero pressure isolates the axial effect.\n"
        f"- **Drained condition.** External pressure is {BASE.external} MPa above an empty "
        "bore at zero gauge pressure. Take zero effective tension in this idealised case. "
        "All cases have zero bending moment.\n\n"
        f"Deduct {BASE.tolerance:.0%} of nominal wall for mill under-tolerance, then "
        f"{BASE.loss:.3f} mm for uniform loss. For example, {1 - BASE.tolerance:.2f} × "
        f"{previous:.3f} − {BASE.loss:.3f} gives {pipe.wall_thickness * 1000:.3f} mm of steel."
    )

    rows = [
        "| Screen | Nominal (mm) | Remaining (mm) | Burst | Collapse | Pull alone | Pressure + pull |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for label, strategy, first in (("API", API, api), ("DNV", DNV, dnv)):
        for wall in (first - WALLS.step, first):
            indices = check(strategy, wall, BASE)
            remaining = section(wall, BASE)[0].wall_thickness * 1000
            cells = " | ".join(f"{u:.3f}" for u in indices)
            rows.append(f"| {label} | {wall:.3f} | {remaining:.3f} | {cells} |")
    yield "checks", "\n".join(rows)

    def axial_limit(wall):
        pipe, steel = section(wall, BASE)
        loads = DesignLoads(internal_pressure=BASE.pressure * 1e6)
        details = API.run_checks(pipe, steel, loads, DesignFactors())["combined"][1]
        return details["yield_tension"] * details["f_d_corrected"] / 1e6, details

    lower, details = axial_limit(previous)
    upper, _ = axial_limit(api)
    yield "tension", (
        f"At {previous:.3f} mm the API screen leaves {lower:.3f} MN of axial "
        f"capacity at operating pressure. The demand is {BASE.tension} MN. "
        f"At {api:.3f} mm the capacity rises to {upper:.3f} MN.\n\n"
        "To check the thinner wall by hand, multiply the steel area by the yield "
        f"strength. The yield pull is {details['yield_tension'] / 1e6:.3f} MN. "
        f"The characteristic burst pressure is {details['p_b'] / 1e6:.3f} MPa. "
        f"Method 1 leaves a fraction √({details['f_d']:.2f}² − "
        f"({BASE.pressure}/{details['p_b'] / 1e6:.3f})²) ≈ "
        f"{details['f_d_corrected']:.4f} of the yield pull available. "
        f"Dividing the applied pull by that reduced capacity gives "
        f"{BASE.tension} / {lower:.3f} ≈ {failed[3]:.3f}."
    )

    rows = [
        "| One change from base | API (mm) | DNV (mm) | Larger wall (mm) |",
        "| --- | ---: | ---: | ---: |",
    ]
    rows.append(f"| Base case | {api:.3f} | {dnv:.3f} | {max(api, dnv):.3f} |")
    for name, label, after, fmt, unit in [
        ("pressure", "Operating overpressure", 30, "g", " MPa"),
        ("external", "Drained external pressure", 20, "g", " MPa"),
        ("tension", "Effective tension", 3.5, "g", " MN"),
        ("loss", "Wall loss", 3, ".3f", " mm"),
        ("tolerance", "Mill under-tolerance", 0.125, ".1%", ""),
        ("yield_mpa", "Yield strength", 400, "g", " MPa"),
    ]:
        case = replace(BASE, **{name: after})
        label += f" from {getattr(BASE, name):{fmt}} to {after:{fmt}}{unit}"
        a, d = (size(s, case) for s in (API, DNV))
        rows.append(f"| {label} | {a:.3f} | {d:.3f} | {max(a, d):.3f} |")
    yield "sensitivity", "\n".join(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail on stale figures")
    args = parser.parse_args()
    original = text = DRAFT.read_text(encoding="utf-8")
    for name, body in blocks():
        start, end = f"<!-- {name} -->", f"<!-- /{name} -->"
        if text.count(start) != 1 or text.count(end) != 1:
            raise ValueError(f"Expected one {name} block")
        left, rest = text.split(start)
        _, right = rest.split(end)
        text = f"{left}{start}\n\n{body}\n\n{end}{right}"
    if args.check:
        if original != text:
            raise SystemExit("Stale draft results. Run the generator without --check.")
    else:
        DRAFT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
