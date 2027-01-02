"""Generate MCP parity expected values from the worldenergydata Python engine.

Same method and file format as generate.py, for tools ported from worldenergydata.
Reads cases-worldenergydata.json and writes
tests/parity/mcp-parity-worldenergydata.json. The adapter renames fields and
labels BOEM events by interest and status. The cost comparison uses the website
award basis and defers four-place rounding to display.
Also writes tests/js/fixtures/bsee-lease-holder-cases.json, the engine's own lease holder cases with their records.

Usage, from the repository root, with a clean worldenergydata checkout of main:

    uv sync --frozen --project ../worldenergydata --python 3.12
    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp-parity/generate_worldenergydata.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import datetime as dt
import functools
import gzip
import json
import sys
from pathlib import Path
from unittest.mock import patch

from generate import ROOT, git, leaves, pattern

sys.path.insert(0, str(ROOT / "scripts" / "mcp"))
sys.path.insert(0, str(ROOT))

CASES = ROOT / "scripts" / "mcp-parity" / "cases-worldenergydata.json"
OUT = ROOT / "tests" / "parity" / "mcp-parity-worldenergydata.json"
HOLDER_CASES = ROOT / "tests" / "js" / "fixtures" / "bsee-lease-holder-cases.json"


def cost_escalation_factor(a):
    from worldenergydata.cost.escalation_mcp import mcp_tool

    r = mcp_tool(dict(a))
    return {
        "factor": r["factor"],
        "amount_usd": r["amount_usd"],
        "reference_year": r["reference_year"],
        "index_path": r["index_path"],
        "index_points": [{k: p[k] for k in ("component", "year", "value")} for p in r["index_points"]],
        "provisional_years": r["provisional_years"],
        "source": {"licence": r["source"]["licence"], "csv_sha256": r["source"]["public_rows_sha256"]},
    }


def cost_scope_crosscheck(a):
    from worldenergydata.cost import scope_crosscheck as xc, scope_crosscheck_mcp as engine

    from build_cost_crosscheck_snapshot import AWARD_BASIS, award_reference, quantity_sources

    # The upstream formatter rounds intermediate rates before comparison and scaling.
    # Defer only that formatter. The engine still computes all positions, percentiles,
    # scaled amounts and six-place index factors from the selected award inputs.
    engine.validate_payload(a)
    reference = award_reference(xc, engine._default_root())
    with patch.object(xc, "_round", lambda value: value):
        r = engine._canonical(xc.cross_check(dict(a), reference=reference))
    engine._assert_public_escalation(r)

    # Apply the same field citations as the snapshot, leaving CAPEX sources intact.
    sources = {row.project: quantity_sources(row) for row in reference.register}
    for check in r["quantity_checks"]:
        for row in check.get("source_rows", []):
            row.update(sources[row["id"]].get(check["register_column"], {}))

    for e in r["elements"] + r["quantity_checks"]:
        if e.get("element") in AWARD_BASIS:
            e["basis"] = AWARD_BASIS[e["element"]]
        for span in (e.get("range"), e.get("scaled_range")):
            if span:
                for key in ("low", "high", "p10", "p50", "p90"):
                    span[key] = xc._round(span[key])
        q = e.get("quote", {})
        if "value_usd_mm_2026" in q:
            q["value_usd_mm_2026"] = xc._round(q["value_usd_mm_2026"])
        position = q.get("position") or e.get("position")
        if position:
            position["unit_value"] = xc._round(position["unit_value"])

    def number(text):
        return None if text is None else float(text)  # the engine returns published unit rates as the CSV text

    def quote(q):
        out = {k: q[k] for k in ("value", "currency", "money_year", "cost_scope", "value_usd_mm_2026", "not_compared") if k in q}
        if "escalation" in q:
            out["escalation_factor"] = q["escalation"]["factor"]
        return out | {"position": q["position"]}

    def row(x):
        if x["dataset"] == "unit_rates":
            values = {"restated_usd_2026": {k: xc._round(v) for k, v in x["restated_usd_2026"].items()},
                      "published": {k: number(x["published"][k]) for k in ("value", "low", "high")}}
        else:
            values = {"value": xc._round(x["value"]) if "escalation" in x else x["value"]}
            if "published" in x:
                values["published"] = {k: x["published"][k] for k in ("capex_usd_mm", "well_count", "capex_scope")}
        if "escalation" in x:
            values |= {"money_year": x["published"]["money_year"], "escalation_factor": x["escalation"]["factor"]}
        return {"id": x["id"], "source_url": x["source_url"]} | values

    def block(e, names):
        out = {k: e[k] for k in names if k in e}
        if "quote" in e:
            out["quote"] = quote(e["quote"])
        if "source_rows" in e:
            out["source_rows"] = [row(x) for x in e["source_rows"]]
        return out

    element = ("element", "dataset", "quantity", "rate_unit", "basis", "status", "reason", "range", "scaled_range",
               "candidate_rows", "pending_sources", "rows_with_capex_left_out")
    check = ("quantity", "value", "dataset", "register_column", "status", "reason", "range", "position")
    return {
        "money_basis": {k: r["money_basis"][k] for k in ("currency", "money_year")},
        "summary": r["summary"],
        "elements": [block(e, element) for e in r["elements"]],
        "quantity_checks": [block(c, check) for c in r["quantity_checks"]],
    }


@functools.cache
def lease_records():
    """The bundled BOEM records. The build script checks that the engine gets the same rows from them as from the full archives."""
    from build_bsee_lease_history_snapshot import SnapshotSource

    return SnapshotSource()


def lease_provenance(about):
    """The description of the bundled records, under the names that the engine reads."""
    archives = {name: {"address": x["source_url"], "sha256": x["sha256"]} for name, x in about["archives"].items()}
    return {"retrieved_utc": about["retrieved_utc"], "archives": archives}


def label_lease_events(rows):
    """Use the public event names for the engine's generic owner and lease rows."""
    for row in rows:
        if row["event"] == "lease_effective" and row["status"] in {"REJECT", "NO-ISS", "NO-EXE"}:
            row["event"] = "not_issued"
        elif row["event"] == "owner" and row["status"] == "T":
            row["event"] = "terminated_interest"
        elif row["source_file"].endswith("/mv_serreg_lease_owner_groups.txt"):
            detail = (row["detail"] or "").lower()
            row["event"] = "operating_rights" if "operating right" in detail and "title" not in detail else "assignment_group"


def bsee_lease_history(a):
    from worldenergydata.bsee.boem_lease_history import mcp_tool

    source = lease_records()
    r = mcp_tool(dict(a), source=source, provenance=lease_provenance(source.about))
    if "error" in r:
        raise ValueError(r["error"]["message"])
    label_lease_events(r["rows"])
    names = ("query", "leases", "rows", "holders_by_lease", "holder_periods", "holders_source", "holders_as_of", "holders_message", "interest_check")
    out = {k: r[k] for k in names if k in r} | {"row_count": len(r["rows"])}
    if "holder_periods" in r:
        out["holding_count"] = sum(len(p["holders"]) for p in r["holder_periods"])
    return out


def lease_holder_cases(repo):
    """The engine's own holder cases, with the BOEM record spans they run on in the layout of the bundled records."""
    lease_records()
    from build_bsee_lease_history_snapshot import pack
    from worldenergydata.bsee.boem_lease_history import MEMBER_COLUMNS, BoemLeaseSource

    spans = repo / "tests" / "fixtures" / "bsee" / "boem_raw_holders"
    full = BoemLeaseSource(spans)
    spec = json.loads((repo / "tests" / "fixtures" / "mcp" / "bsee_lease_history_holders.json").read_text(encoding="utf-8"))
    packed, _ = pack(full, {}, json.loads((spans / "provenance.json").read_text(encoding="utf-8"))["leases"])
    return {
        "about": "Generated by scripts/mcp-parity/generate_worldenergydata.py. cases are those of tests/fixtures/mcp/bsee_lease_history_holders.json in "
                 "worldenergydata, unchanged. records are the BOEM record spans they run on, tests/fixtures/bsee/boem_raw_holders, in the layout of "
                 "mcp-server/data/bsee_lease_history.jsonl.gz. Record numbers and sha256 are those of the spans, not of the BOEM files.",
        "worldenergydata_commit": git(repo, "rev-parse", "HEAD"),
        "source": spec["source"],
        "members": {member: {"sha256": full.digest(member)} for member in MEMBER_COLUMNS},
        "records": [json.loads(line) for line in gzip.decompress(packed).decode("utf-8").splitlines()],
        "cases": spec["cases"],
    }


def cash_flow_value(a):
    import numpy as np
    from worldenergydata.common.finance import internal_rates_of_return, select_internal_rate
    from worldenergydata.fdas.core.financial import calculate_npv, payback_analysis

    flows = np.asarray(a["cash_flows"], dtype=float)
    rate = a["discount_rate_percent"] / 100.0
    monthly = a["period"] == "monthly"
    rates = internal_rates_of_return(flows)
    try:
        irr = select_internal_rate(rates)[0]
    except ValueError:
        irr = None
    pb = payback_analysis(flows, a["period"])
    reached = pb.status == "reached"
    return {
        "npv": calculate_npv(flows, rate, a["period"]),
        "discount_rate_per_period": (1.0 + rate) ** (1 / 12) - 1.0 if monthly else rate,
        "irr_per_period": irr,
        "irr_annual": None if irr is None else ((1.0 + irr) ** 12 - 1.0 if monthly else irr),
        "rates_per_period": rates,
        "payback_status": pb.status,
        # The Node tool gives no period count for a payback not reached (Python: len(flows), inf).
        "payback_periods": pb.periods if reached else None,
        "payback_years": pb.years if reached else None,
        "payback_falls_below_zero_again_at": pb.falls_below_zero_again_at if reached else None,
    }


def after_tax_field_value(a):
    import numpy as np
    from worldenergydata.economics.field_valuation import (
        after_tax_cash_flow,
        economic_life,
        internal_rate_of_return,
        mid_year_npv,
        tax_deductions,
    )

    # Unit rename only: USD/bbl x MMbbl = USD million.
    revenue = np.asarray(a["production_mmbbl"], dtype=float) * np.asarray(a["price_usd_per_bbl"], dtype=float)
    capex = a["capex_usd_million"]
    cash = after_tax_cash_flow(
        revenue, a["opex_usd_million"], capex, a["abandonment_usd_million"],
        a["tax_rate_percent"] / 100.0, a["expensed_fraction"], a["amortisation_years"],
    )
    rate = a["discount_rate_percent"] / 100.0
    irr = internal_rate_of_return(cash.net)
    return {
        "revenue_usd_million": revenue.tolist(),
        "tax_deductions_usd_million": tax_deductions(capex, a["expensed_fraction"], a["amortisation_years"]).tolist(),
        "tax_usd_million": cash.tax.tolist(),
        "net_cash_flow_usd_million": cash.net.tolist(),
        "total_tax_usd_million": float(cash.tax.sum()),
        "total_net_cash_flow_usd_million": float(cash.net.sum()),
        "npv_usd_million": mid_year_npv(cash.net, rate, a.get("first_year_offset_years", 0.0)),
        "irr_percent": None if irr is None else irr * 100.0,
        "economic_life_years": economic_life(revenue, a["opex_usd_million"]),
    }


def development_type_compare(a):
    from worldenergydata.economics.development_case_compare import DevelopmentCase, compare_cases

    # Renames only: percent to fraction, label to name, each line to <line>_delta_usd_million.
    out = compare_cases(
        [DevelopmentCase(name=c["label"], **{k: v for k, v in c.items() if k != "label"}) for c in a["cases"]], a["price_usd_per_bbl"], a["discount_rate_percent"] / 100.0,
        a["tax_rate_percent"] / 100.0, a["expensed_fraction"], a["amortisation_years"],
    )
    return {"cases": [
        {"label": r.name, "npv_usd_million": r.npv_usd_million,
         "break_even_price_usd_per_bbl": r.break_even_price_usd_per_bbl,
         "difference_by_line": {f"{k}_delta_usd_million": v for k, v in r.difference_by_line_usd_million.items()},
         "break_even_recovery_factor": r.break_even_recovery_factor, "break_even_uptime": r.break_even_uptime}
        for r in out.cases
    ]}


def metocean_weibull_hs(a):
    from worldenergydata.metocean.ndbc_analysis import mcp_tool

    r = mcp_tool(dict(a))
    return {
        "n_samples": r["n_samples"],
        "n_params": r["n_params"],
        "weibull_shape": r["shape"],
        "scale_m": r["scale_m"],
        "location_m": r["location_m"],
        "hs_at_exceedance": [{"probability": h["probability"], "hs_m": h["hs_m"]} for h in r["hs_at_exceedance"]],
    }


# The engine gives one name per series. Check period labels independently against EIA's notes at
# https://www.eia.gov/dnav/pet/pet_sum_sndw_a_epllpz_sae_mbbl_w.htm and
# https://www.eia.gov/dnav/pet/pet_stoc_wstk_dcu_nus_w.htm. Earlier propane values match the inclusive
# history. For total stocks, the earlier basis is inferred from the date EIA revised back to.
EIA_DEFINITION_CHANGES = {
    "WPRSTUS1": (
        "2015-01-02",
        "Propane and propylene stocks including propylene held at terminals (EIA did not remove terminal "
        "propylene before the week ending 2015-01-02; these weeks equal EIA series W_EPLLPZ_SAE_NUS_MBBL)",
        "Propane and propylene stocks excluding propylene held at terminals (EIA removed terminal propylene "
        "back to the week ending 2015-01-02)",
    ),
    "WTTSTUS1": (
        "2015-01-02",
        "U.S. crude oil and petroleum product stocks including propylene held at terminals "
        "(assumed from the start date of EIA's revision)",
        "U.S. crude oil and petroleum product stocks excluding propylene held at terminals",
    ),
}


def eia_inventory_definitions(series, name, rows):
    def span(part, definition):
        return {"first_week_ending": part[0]["week_ending"], "last_week_ending": part[-1]["week_ending"],
                "definition": definition}

    if series not in EIA_DEFINITION_CHANGES:
        return [span(rows, name)]
    change, before, after = EIA_DEFINITION_CHANGES[series]
    parts = [([r for r in rows if r["week_ending"] < change], before), ([r for r in rows if r["week_ending"] >= change], after)]
    return [span(part, text) for part, text in parts if part]


def eia_weekly_series(a):
    from worldenergydata.eia.weekly_series import load_snapshot, mcp_tool

    # Snapshot age is not compared: the tool reads no clock, so today is fixed here.
    r = mcp_tool(dict(a), snapshot=load_snapshot(WORLDENERGYDATA / "data" / "modules" / "eia" / "weekly"), today=dt.date(2026, 12, 31))
    return {
        "series_name": r["name"],
        "unit": r["unit"],
        "covered": r["covered"],
        "n_weeks": r["row_count"],
        "weeks": r["rows"],
        "weeks_without_value": r["weeks_without_value"],
        "inventory_definitions": eia_inventory_definitions(a["series"], r["name"], r["rows"]),
        "source": {k: r["source"][k] for k in ("address", "release_date", "retrieved_utc", "file_sha256")},
    }


def safety_incidence_rate(a):
    from worldenergydata.hse.incidence_rate import incidence_rate
    from worldenergydata.hse.peer_quartiles import peer_quartiles

    out = {"rate_per_200000_hours": incidence_rate(a["incident_count"], a["hours_worked"])}
    if "peer_rates" in a:
        out["peer_quartiles"] = peer_quartiles(a["peer_rates"])  # None below 10 rates; the tool's schema refuses those
    return out


WORLDENERGYDATA = None  # the checkout given by --worldenergydata, set in main()
MOORING_TABLE = "data/modules/subsea/curated/mooring_components.csv"


def mooring_chain_mbl(a):
    """Match one chain row by grade and link text and finite numeric size in mm.

    Only tabulated sizes qualify for parity. Accept Python numbers and equivalent
    NumPy integer and floating scalars, never arrays or durations.
    """
    from scripts.reusable.new_tool import keys, line, number
    from worldenergydata.subsea.models.mooring import load_mooring_components

    keys(a, "mooring_chain_mbl", ("grade", "link_type", "diameter_mm"))
    grade = line(a["grade"], "grade")
    link = line(a["link_type"], "link_type")
    size = a["diameter_mm"]
    if hasattr(size, "dtype"):
        import numpy as np

        # timedelta64 is an np.integer, but its dtype kind is 'm'.
        if isinstance(size, np.generic) and size.dtype.kind in "iuf":
            size = size.item()
    size = number(size, "diameter_mm")

    # The engine is the curated table: one chain row per grade, link type and diameter, with its formulas.
    rows = [r for r in load_mooring_components(WORLDENERGYDATA / MOORING_TABLE)
            if r.component_type == "chain" and r.grade == grade and r.link_type == link and r.size_mm == size]
    if len(rows) != 1:
        raise ValueError(f"mooring_chain_mbl: {len(rows)} table rows for {a}")
    r = rows[0]
    return {"mbl_kn": r.mbl_kn, "proof_load_kn": r.proof_load_kn, "mbl_formula": r.mbl_formula,
            "proof_formula": r.proof_formula, "grade": r.grade, "link_type": r.link_type}


ADAPTERS = {
    "eia_weekly_series": eia_weekly_series,
    "mooring_chain_mbl": mooring_chain_mbl,
    "metocean_weibull_hs": metocean_weibull_hs,
    "cost_escalation_factor": cost_escalation_factor,
    "bsee_lease_history": bsee_lease_history,
    "cost_scope_crosscheck": cost_scope_crosscheck,
    "cash_flow_value": cash_flow_value,
    "after_tax_field_value": after_tax_field_value,
    "development_type_compare": development_type_compare,
    "safety_incidence_rate": safety_incidence_rate,
}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path, help="worldenergydata checkout")
    repo = ap.parse_args(argv).worldenergydata.resolve()
    global WORLDENERGYDATA
    WORLDENERGYDATA = repo
    if git(repo, "status", "--porcelain", "--untracked-files=no"):
        sys.exit("worldenergydata checkout has local changes; use a clean checkout of main")

    from worldenergydata.cost import escalation_mcp

    if repo not in Path(escalation_mcp.__file__).resolve().parents:
        sys.exit(f"imported worldenergydata from {escalation_mcp.__file__}, not from {repo}")

    spec = json.loads(CASES.read_text(encoding="utf-8"))
    tools = {}
    for tool, entry in spec["tools"].items():
        cases = []
        for case in entry["cases"]:
            got = dict(leaves(ADAPTERS[tool](case["arguments"])))
            unknown = sorted({pattern(p) for p in got} - set(entry["outputs"]))
            if unknown:
                sys.exit(f"{tool}: adapter returned outputs without a tolerance: {unknown}")
            cases.append({**case, "expected": got})
        tools[tool] = {**entry, "cases": cases}

    commit = git(repo, "rev-parse", "HEAD")
    doc = {
        "about": spec["about"],
        "worldenergydata": {
            "repository": "https://github.com/vamseeachanta/worldenergydata",
            "commit": commit,
            "commit_is_origin_main": commit == git(repo, "rev-parse", "origin/main"),
            "generated": dt.date.today().isoformat(),
            "python": sys.version.split()[0],
        },
        "generator": "scripts/mcp-parity/generate_worldenergydata.py",
        "not_compared": spec["not_compared"],
        "known_drift": spec["known_drift"],
        "tools": tools,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    HOLDER_CASES.write_text(json.dumps(lease_holder_cases(repo), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {HOLDER_CASES.relative_to(ROOT)}")
    print(f"wrote {OUT.relative_to(ROOT)}: {sum(len(t['cases']) for t in tools.values())} cases, {commit[:12]}")


if __name__ == "__main__":
    main()
