"""Write the reference rows of cost_scope_crosscheck from a worldenergydata checkout.

    mcp-server/data/cost_scope_crosscheck_rows.json  the rows and the element definitions
    mcp-server/data/cost_scope_crosscheck.json       sha256, source tables, licence notes

The rows are selected by the engine itself (worldenergydata.cost.scope_crosscheck and its loaders, which
validate every table), so the Node tool holds no copy of the selection rules. Only the columns that the
tool shows are kept: the verbatim source quotes, operators and partners stay in worldenergydata. Every
row keeps its source address, the year it refers to, its money year and its retrieval date. The price
indices are not copied; the tool reads the snapshot of cost_escalation_factor.

From the repository root, with a clean worldenergydata checkout of main:

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_cost_crosscheck_snapshot.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "mcp-server" / "data"
REPO = "https://github.com/vamseeachanta/worldenergydata"


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout.strip()


# The website compares whole awards. Keep the original file hashes and make the
# denominator explicit wherever the input table rounds or uses a different scope.
AWARD_BASIS = {
    "surf_km": "Award value divided by the stated line length. Included equipment varies by award. "
               "See each scope_note and derivation for the equipment and lengths counted.",
    "host_tonnes": "Fabrication award divided by stated weight. Scopes include fixed-platform topsides only "
                   "and complete floating hosts. The weight basis varies by award.",
}


def award_reference(xc, repo):
    reference = xc.load_reference(repo)
    for row in reference.rates or []:
        if row["RATE_ID"] == "inst-culzean-subsea7-2015":
            row.update(
                RATE_LOW=str(150 / (52 + 3.6)),
                DERIVATION="RATE_LOW = 150 / (52 + 3.6) (USD MM / km of export and condensate pipelines)",
                NOTES="The award exceeds USD 150 million. Both pipelines count towards the 55.6 km total. "
                      "https://www.subsea7.com/content/dam/subsea7-corporate2018/Company_News/2015/SUBCCulzean01092015_F.pdf",
            )
        elif row["RATE_ID"] == "inst-sakarya-subsea7-2023":
            row.update(
                RATE_LOW=str(750 / 37),
                DERIVATION="RATE_LOW = 750 / 37 (USD MM / km of infield flowlines)",
                NOTES="The award exceeds USD 750 million. It includes 47 km of umbilicals, excluded from the flowline length. "
                      "https://www.subsea7.com/en/media/company-news/2023/Subsea7_confirms_major_contract_offshore_Turkiye.html",
            )
        elif row["RATE_ID"] == "sub-jack-stmalo-cameron-2010":
            row.update(
                VALUE_KIND="lower_bound", RATE_VALUE="", RATE_LOW=str(230 / 12),
                DERIVATION="RATE_LOW = 230 / 12 (USD MM / tree)",
                NOTES="The award for 12 trees exceeds USD 230 million. The announcement gives no upper bound. "
                      "https://ae.marketscreener.com/quote/stock/CAMERON-INTERNATIONAL-COR-11973/news/CAMERON-INTL-Cameron-Receives-Award-for-Subsea-Systems-from-Chevron-13301472/",
            )
        elif row["RATE_ID"] == "inst-qatargas-mcdermott-2023":
            row.update(RATE_LOW=str(750 / 190), RATE_HIGH=str(1500 / 190))
        elif row["RATE_ID"] == "flt-martin-linge-topsides-2012":
            row["NOTES"] = "Fixed-platform topsides only, including living quarters. The 25,000 t weight is approximate."
    return reference


def number(text):
    return float(text) if text else None


def rate_rows(xc, ur, rates):
    """Valued rows of each element in table order, then its sources not read yet, as _unit_rate_element selects them."""
    rows = []
    for element, spec in xc.UNIT_RATE_ELEMENTS.items():
        def item_ok(row, item=spec["item"]):
            return item is None or bool(re.search(item, row["ITEM"], re.IGNORECASE))

        for r in ur.select(rates, category=spec["category"], unit=spec["unit"], currency="USD", scope=spec["scope"]):
            if item_ok(r):
                rows.append({
                    "element": element, "id": r["RATE_ID"], "source_context": r["SOURCE_CONTEXT"], "region": r["REGION"],
                    "value_kind": r["VALUE_KIND"], "value": number(r["RATE_VALUE"]), "low": number(r["RATE_LOW"]),
                    "high": number(r["RATE_HIGH"]), "source_year": int(r["YEAR"]), "money_year": int(r["MONEY_YEAR"]),
                    "scope_note": r["SCOPE_NOTE"], "derivation": r["DERIVATION"], "notes": r["NOTES"], "confidence": r["CONFIDENCE"],
                    "source_title": r["SOURCE_TITLE"], "source_url": r["SOURCE_URL"], "page_reference": r["PAGE_REFERENCE"],
                    "retrieved": r["ACCESSED_DATE"],
                })
        rows += [
            {"element": element, "id": r["RATE_ID"], "pending": True} for r in rates
            if r["PROVENANCE"] == "todo" and r["CATEGORY"] == spec["category"] and r["UNIT"] == spec["unit"] and item_ok(r)
        ]
    return rows


# Only publish reviewed field citations from NOTES, never the free text.
QUANTITY_SOURCES = {
    "Sole gas project (upstream)": {
        "umbilical_km": ("Oil & Gas Journal, offshore phase of Sole field development", "Offshore works", 2019),
    },
    "Begonia (Block 17/06 tie-back to Pazflor)": {
        "umbilical_km": ("ANPG, Primeiro Óleo newsletter, edition 39", "p. 2", 2025),
    },
    "Aseng Gas Monetization Project (Block I)": {
        "umbilical_km": ("Subsea7, installation award offshore Equatorial Guinea", "Contract scope", 2026),
    },
    "Atoll Phase One": {
        "umbilical_km": ("Subsea7, Atoll installation award", "p. 1", 2016),
    },
}


def quantity_sources(row):
    sources = {}
    for column, (title, page, year) in QUANTITY_SOURCES.get(row.project, {}).items():
        match = re.search(rf"\b{column.upper()}=(https://[^\s;]+)", row.notes)
        if not match or row.quantities[column] is None:
            raise ValueError(f"Missing {column} evidence for {row.project}")
        sources[column] = {"source_title": title, "source_url": match[1], "page_reference": page, "source_year": year}
    return sources


def register_rows(xc, register):
    columns = list(dict.fromkeys(xc.REGISTER_QUANTITIES.values()))
    return [
        {
            "id": r.project, "region": r.region, "development_type": r.development_type, "fid_year": r.fid_year,
            "has_capex": r.has_capex, "capex_usable": xc._register_usable_capex(r), "capex_usd_mm": r.capex_usd_mm,
            "capex_scope": r.capex_scope, "money_year": r.money_year,
            "quantities": {c: r.quantities[c] for c in columns if r.quantities[c] is not None},
            **({"quantity_sources": sources} if (sources := quantity_sources(r)) else {}),
            "confidence": r.confidence, "source_title": r.source_title, "source_url": r.source_url,
            "page_reference": r.page_reference, "retrieved": r.accessed_date,
        }
        for r in register
        if r.development_type not in ("", "unknown")  # not a label that a scope can be matched on
    ]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path)
    repo = ap.parse_args(argv).worldenergydata.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no"):
        sys.exit("worldenergydata checkout has local changes; use a clean checkout of main")
    commit = git(repo, "rev-parse", "HEAD")
    if commit != git(repo, "rev-parse", "origin/main"):
        sys.exit("worldenergydata checkout is not at origin/main")

    from worldenergydata.cost import scope_crosscheck as xc
    from worldenergydata.cost import scope_crosscheck_mcp as engine
    from worldenergydata.cost import unit_rates as ur

    if repo not in Path(xc.__file__).resolve().parents:
        sys.exit(f"imported worldenergydata from {xc.__file__}, not from {repo}")
    reference = award_reference(xc, repo)
    failed = {k: v for k, v in reference.datasets.items() if v["status"] != "loaded"}
    if failed:
        sys.exit(f"reference tables not loaded: {failed}")
    if any(r["PROVENANCE"] != "todo" for r in reference.opex):
        sys.exit("field OPEX rows now hold values: the Node tool gives no OPEX range yet, so extend it first")

    rows = {
        "elements": {
            key: {"per": spec["per"], "divisor": spec["divisor"], "basis": AWARD_BASIS.get(key, spec["basis"]),
                  "selection": {k: spec[k] for k in ("category", "unit", "scope", "item")} | {"currency": "USD"}}
            for key, spec in xc.UNIT_RATE_ELEMENTS.items()
        },
        "register_quantities": xc.REGISTER_QUANTITIES,
        "capex_excluded_terms": list(xc.REGISTER_EXCLUDE_TERMS),
        "unit_rates": rate_rows(xc, ur, reference.rates),
        "register": register_rows(xc, reference.register),
        "opex_pending": [r["OBSERVATION_ID"] for r in reference.opex if r["UNIT"] == "per_boe"],
    }
    text = json.dumps(rows, indent=1, ensure_ascii=False) + "\n"
    tables = []
    for name in ("unit_rates", "sanctioned_register", "field_opex"):
        tables.append({
            "table": name,
            "files": [
                {"path": label[label.rfind("data/modules/"):], "sha256": sha,
                 "address": f"{REPO}/blob/{commit}/{label[label.rfind('data/modules/'):]}"}
                for label, sha in sorted(reference.datasets[name]["files"].items())
            ],
            "licence": None,
            "licence_note": engine.TABLES[name]["licence_note"],
        })
    about = {
        "schema": "cost_scope_crosscheck_snapshot.v1",
        "rows_file": "cost_scope_crosscheck_rows.json",
        "rows_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
        "counts": {k: len(rows[k]) for k in ("unit_rates", "register", "opex_pending")},
        "worldenergydata_commit": commit,
        "tables": tables,
        "left_out": "QUOTED_TEXT, OPERATOR, PARTNERS and every column that the tool does not show",
    }
    (DATA / about["rows_file"]).write_text(text, encoding="utf-8")
    (DATA / "cost_scope_crosscheck.json").write_text(json.dumps(about, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {about['counts']} from {commit[:12]}")


if __name__ == "__main__":
    main()
