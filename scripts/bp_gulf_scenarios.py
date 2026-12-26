"""Scenarios for the BP Gulf of America study: what it takes to hold today's output.

Runs on the worldenergydata BP Gulf model and writes scenarios.json next to the
study's results.json. Every case uses the model's middle case at $70 Brent;
only the inputs in SCENARIO_INPUTS change, and each carries its basis.

    uv run --no-project --with numpy,pandas,scipy,pyyaml \\
        python scripts/bp_gulf_scenarios.py /path/to/worldenergydata [--check]

worldenergydata must be importable (its packages on PYTHONPATH, or installed).
"""

from __future__ import annotations

import json
import numbers
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/articles/bp-gulf-of-america-value-five-platforms-two-hubs/scenarios.json"
YEARS = list(range(2027, 2046))
FIRST_YEAR, LAST_YEAR = 2027, 2056  # cash-flow years of projects(); valuation date 1 January 2027
LEAD_YEARS = (3, 2, 1)  # capital in three equal parts, three, two and one years before first oil


def capital_years(first_oil) -> list[int]:
    """Years that carry the three equal capital parts of a project with this first-oil year.

    Accepted input: an integer year from 2027 to 2056 (a Python or NumPy integer).
    Refused with ValueError: booleans and NumPy booleans, NaN, None, floats such as
    2029.5, complex, str, datetime, timedelta and np.timedelta64 (a NumPy integer
    subclass, so its dtype kind is checked), masked entries and years outside the range.
    A hypothetical project has spent nothing before 1 January 2027, so a part due
    earlier is booked in 2027, never wrapped round to the end of the range.
    """
    kind = getattr(getattr(first_oil, "dtype", None), "kind", "i")
    if isinstance(first_oil, bool) or kind not in "iu" or not isinstance(first_oil, numbers.Integral):
        raise ValueError(f"first_oil must be an integer year, got {first_oil!r}")
    if not FIRST_YEAR <= int(first_oil) <= LAST_YEAR:
        raise ValueError(f"first_oil must be from {FIRST_YEAR} to {LAST_YEAR}, got {first_oil!r}")
    return [max(int(first_oil) - k, FIRST_YEAR) for k in LEAD_YEARS]


def last_output_year(first_year, life) -> int:
    """Last calendar year with output when the model produces in years first_year .. first_year + life - 1.

    The model's output mask is ``arange(len(years)) < life``, so first_year + life is the
    first year with no output. Accepted input: integers (Python or NumPy), life at least 1.
    Refused with ValueError as in capital_years: booleans, NaN, None, floats, complex,
    str, datetime, timedelta, np.timedelta64 and masked entries; life below 1.
    """
    for name, value in (("first_year", first_year), ("life", life)):
        kind = getattr(getattr(value, "dtype", None), "kind", "i")
        if isinstance(value, bool) or kind not in "iu" or not isinstance(value, numbers.Integral):
            raise ValueError(f"{name} must be an integer, got {value!r}")
    if int(life) < 1:
        raise ValueError(f"life must be at least 1 year, got {life!r}")
    return int(first_year) + int(life) - 1

# Judgement inputs, all gross unless stated. BP net factor = working interest x (1 - 12.5% royalty).
SCENARIO_INPUTS = {
    "near_host_tieback": {
        "count": 4, "first_oil": [2029, 2030, 2031, 2032], "peak_boed_gross": 15000, "mmboe_gross": 30,
        "capex_musd_gross": 600, "bp_net_factor": 0.525,
        "basis": "judgement, sized on BP's 2025 starts: Argos Southwest Extension (3 wells, 20,000 boe/d) and "
                 "Atlantis Drill Center 1 (2 wells, 15,000 boe/d). Cost $20/boe gross, about twice Ballymore's ($1.6 bn for more than 150 MMboe, at most $10.7/boe), allowing for smaller tiebacks. "
                 "BP 60% working interest, the average of its operated hubs.",
    },
    "boosting_and_injection": {
        "count": 3, "first_oil": [2029, 2030, 2031], "peak_boed_gross": 12000, "mmboe_gross": 20,
        "capex_musd_gross": 400, "bp_net_factor": 0.5,
        "basis": "judgement, sized on the Thunder Horse subsea pump (15,000 boe/d from 2028, 'comparable to drilling up "
                 "to two new wells') and the Atlantis water-injection expansion (10,000 boe/d). Cost set at two "
                 "infill wells of $200 m. BP 57% working interest.",
    },
    "hold_by_infill": {
        "hold_until": 2040,
        "basis": "model infill programme with no cap on the wells per year: each operated hub is held at its rate of "
                 "the twelve months to September 2026 until 2040. An upper bound; public data does not show the targets.",
    },
    "selldown": {"bp_interest": 0.6, "basis": "judgement; reports in June 2026 said BP had considered sales of up to 50% stakes in earlier discussions."},
    "defer_years": 2,
}


def main() -> int:
    import numpy as np  # noqa: PLC0415

    wed = Path(sys.argv[1]).resolve()
    sys.path.insert(0, str(wed / "scripts/economics/bp_gulf"))
    import bp_gulf_model as m  # noqa: PLC0415
    from worldenergydata.economics.field_valuation import (  # noqa: PLC0415
        _require, after_tax_cash_flow, internal_rate_of_return, mid_year_npv, ramp_plateau_decline)

    OP, NONOP, NEW = m.OPERATED, m.NON_OPERATED, m.NEW_HUBS

    def series(res, names):
        out = np.zeros(len(YEARS))
        for n in names:
            for y, v in zip(res[n].years, res[n].net_boed):
                if y in YEARS:
                    out[YEARS.index(y)] += v / 1e3
        return out

    def capex(res, names):
        return float(sum(c for n in names for y, c in zip(res[n].years, res[n].cash.capex) if 2027 <= y <= 2035))

    def projects(case, spec):
        """Extra net boe/d through existing hosts: variable cost, sustaining capex and tax; no host fixed cost.

        Accepted spec: first_oil a list of years accepted by capital_years(); peak_boed_gross,
        mmboe_gross and capex_musd_gross finite real numbers above 0; bp_net_factor in (0, 1].
        Booleans, NumPy booleans, None, complex, str, timedelta and datetime values are refused
        before the finiteness check of worldenergydata's _require.
        """
        for name in ("peak_boed_gross", "mmboe_gross", "capex_musd_gross", "bp_net_factor"):
            value = spec[name]
            kind = getattr(getattr(value, "dtype", None), "kind", "f")
            if isinstance(value, bool) or kind not in "iuf" or not isinstance(value, numbers.Real):
                raise ValueError(f"{name} must be a real number, got {value!r}")
            _require(name, float(value), minimum=1e-12)
        if spec["bp_net_factor"] > 1:
            raise ValueError(f"bp_net_factor must be at most 1, got {spec['bp_net_factor']!r}")
        for y in spec["first_oil"]:
            capital_years(y)  # refuses anything but an integer year from 2027 to 2056
        starts = [int(y) for y in spec["first_oil"]]
        s = case.settings
        crude, gas, boe = m.realised(case)
        ratio = s["new_hubs"]["common"]["gas_scf_per_bbl"] / 1000.0
        years = np.arange(FIRST_YEAR, LAST_YEAR + 1)
        boed, cap = np.zeros(len(years)), np.zeros(len(years))
        f = spec["bp_net_factor"]
        for start in starts:
            prof = ramp_plateau_decline(spec["mmboe_gross"] * 1e6 * f, spec["peak_boed_gross"] * f, 0.5, 0.6, 0.12, 30)
            i = start - FIRST_YEAR
            boed[i:] += prof[: len(years) - i]
            for y in capital_years(start):
                cap[y - FIRST_YEAR] += spec["capex_musd_gross"] * f / 0.875 / 3  # capex at working interest
        annual = 365.0 / 1e6
        oil = boed / (1 + ratio * boe)
        revenue = oil * (crude + ratio * gas) * annual
        opex = (1 - s["operating_cost"]["fixed_fraction"]) * m.unit_cash_cost(case) * boed * annual
        capex_all = cap + boed * annual * s["new_hubs"]["common"]["sustaining_capex_usd_per_boe"]
        tax = s["tax"]
        cash = after_tax_cash_flow(revenue, opex, capex_all, np.zeros(len(years)), tax["federal_rate"],
                                   tax["expensed_fraction"], tax["amortisation_years"])
        return {
            "kboed": np.array([boed[int(y - 2027)] / 1e3 for y in YEARS]),
            "npv10": float(mid_year_npv(cash.net, 0.10, 0)),
            "capex": float(sum(c for y, c in zip(years, capex_all) if y <= 2035)),
            "irr": internal_rate_of_return(cash.net),
            "net_mmboe": float(boed.sum() * annual),
        }

    def summary(label, res, new=True, extra=()):
        op, non = series(res, OP), series(res, NONOP)
        hubs = series(res, NEW) if new else np.zeros(len(YEARS))
        added = sum((e["kboed"] for e in extra), np.zeros(len(YEARS)))
        npv = m.group_npv(res, OP + NONOP) + (m.group_npv(res, NEW) if new else 0.0) + sum(e["npv10"] for e in extra)
        spend = capex(res, OP + NONOP) + (capex(res, NEW) if new else 0.0) + sum(e["capex"] for e in extra)
        total = op + non + hubs + added
        return {
            "label": label,
            "kboed": {"producing": (op + non).round(1).tolist(), "new_hubs": hubs.round(1).tolist(),
                      "added": added.round(1).tolist(), "total": total.round(1).tolist()},
            "npv10": round(npv, 1),
            "capex_2027_2035": round(spend, 1),
            "infill_wells_2027_2035": round(float(sum(res[n].wells[:9].sum() for n in OP)), 1),
            "infill_wells_by_hub": {n: round(float(res[n].wells[:9].sum()), 1) for n in OP},
        }

    out = {"units": "BP net boe/d after royalty (thousand); USD million; NPV10 at 1 January 2027, $70 Brent",
           "years": YEARS, "inputs": SCENARIO_INPUTS}
    case = m.Case()
    base = m.run(case)
    out["plan"] = summary("Two new hubs (BP's plan)", base)
    out["no_new_hubs"] = summary("No new hubs, infill at the recent pace", base, new=False)
    tie = projects(case, SCENARIO_INPUTS["near_host_tieback"])
    boost = projects(case, SCENARIO_INPUTS["boosting_and_injection"])
    out["brownfield"] = summary("No new hubs: near-host tiebacks, boosting and water injection", base, False, (tie, boost))
    out["brownfield"]["tiebacks"] = {k: v for k, v in tie.items() if k != "kboed"}
    out["brownfield"]["boosting"] = {k: v for k, v in boost.items() if k != "kboed"}

    f = m.fits()
    saved = dict(f["pace"])
    try:
        for h in OP:
            f["pace"][h] = 50.0
        c = m.Case()
        c.settings["drilling"]["hold_until"] = SCENARIO_INPUTS["hold_by_infill"]["hold_until"]
        c.settings["drilling"]["taper_to_zero"] = SCENARIO_INPUTS["hold_by_infill"]["hold_until"] + 1
        out["hold_by_infill"] = summary("No new hubs, as many infill wells at the operated hubs as it takes", m.run(c), new=False)
    finally:
        f["pace"].update(saved)
    out["recent_wells_per_year_operated"] = round(sum(saved[h] for h in OP), 2)

    c = m.Case()
    c.settings["new_hubs"]["common"]["bp_interest"] = SCENARIO_INPUTS["selldown"]["bp_interest"]
    out["selldown"] = summary("Sell 40% of both new hubs (sale price not counted)", m.run(c))

    d = SCENARIO_INPUTS["defer_years"]
    c = m.Case()
    for h in NEW:
        s = c.settings["new_hubs"][h]
        s["first_oil"] += d
        s["capex_phasing"] = {(int(k) + d if int(k) >= 2027 else int(k)): v for k, v in s["capex_phasing"].items()}
    out["defer"] = summary("Both new hubs two years later, spending moved too", m.run(c))
    out["late"] = summary("Both new hubs two years late, spending on schedule", m.run(m.Case(delay_years=d)))

    # Roadmap facts from the model, and the host ages that make life extension part of every case.
    out["new_hub_gross_bopd"] = {h: {int(y): round(float(v)) for y, v in zip(base[h].years, base[h].gross_oil_bopd)
                                     if 2029 <= y <= 2040} for h in NEW}
    out["producing_gross_bopd"] = {h: {int(y): round(float(v)) for y, v in zip(base[h].years, base[h].gross_oil_bopd)
                                       if y in (2030, 2035)} for h in OP}
    out["producing_end_year"] = {h: last_output_year(base[h].years[0], base[h].life) for h in OP}
    after = 0.0
    for h in OP:
        r = base[h]
        after += mid_year_npv(np.where(r.years >= 2035, r.cash.net, 0.0), 0.10, r.years[0] - m.FIRST_YEAR)
    out["operated_npv10_from_2035"] = round(float(after), 1)

    text = json.dumps(out, indent=1, default=float) + "\n"
    if "--check" in sys.argv:
        same = OUT.exists() and OUT.read_text(encoding="utf-8") == text
        print("scenarios.json matches" if same else "scenarios.json is out of date")
        return int(not same)
    OUT.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
