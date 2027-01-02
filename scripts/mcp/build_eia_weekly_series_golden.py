"""Golden cases for eia_weekly_series (issue #923), never from the tool.

Each outcome is the result of the worldenergydata engine
worldenergydata.eia.weekly_series.mcp_tool on the worldenergydata snapshot data/modules/eia/weekly/,
renamed to this server's result fields. EIA's notes on terminal propylene supply the stock definitions and
warnings. Fields the engine does not return (the last week on file and the
CSV digest) come from the worldenergydata sidecar _metadata.json. The script stops if the website copies
in mcp-server/data differ from the worldenergydata files byte for byte.

Writes tests/js/fixtures/mcp-golden/eia_weekly_series.json:

    PYTHONPATH=../worldenergydata/packages/worldenergydata-eia/src \
        python3.12 scripts/mcp/build_eia_weekly_series_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "mcp-parity"))
# The parity generator supplies the stock definitions independently of the tool.
from generate_worldenergydata import EIA_DEFINITION_CHANGES, eia_inventory_definitions  # noqa: E402

STOCK_NOTES = {
    "WPRSTUS1": {
        "reference": "U.S. Energy Information Administration, Weekly Supply Estimates, stocks of propane/propylene, "
                     "note on propylene held at terminals, https://www.eia.gov/dnav/pet/pet_sum_sndw_a_epllpz_sae_mbbl_w.htm",
        "before": "These weeks are before 2015-01-02: they include propylene held at terminals, "
                  "although the EIA series name says excluding; see inventory_definitions.",
        "crossing": "The range crosses EIA's change of definition at the week ending 2015-01-02: earlier weeks include "
                    "propylene held at terminals, later weeks exclude it, so the change between 2014-12-26 and 2015-01-02 is not "
                    "a change in stocks alone. On 2015-01-02 EIA's inclusive series W_EPLLPZ_SAE_NUS_MBBL gives 75650 and this "
                    "series 72005 thousand barrels, a difference of 3645. Compare weeks on one side of the change, or use the inclusive series.",
    },
    "WTTSTUS1": {
        "reference": "U.S. Energy Information Administration, U.S. Stocks of Crude Oil and Petroleum Products, "
                     "note on propylene held at terminals, https://www.eia.gov/dnav/pet/pet_stoc_wstk_dcu_nus_w.htm",
        "before": "WTTSTUS1 totals before 2015-01-02 are assumed to include propylene held at terminals.",
        "crossing": "The range crosses EIA's change to WTTSTUS1 on 2015-01-02. Earlier totals are assumed to include "
                    "propylene held at terminals. EIA excludes it from that week on. Compare changes within each period.",
    },
}
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "eia_weekly_series.json"
SNAPSHOT = Path("data") / "modules" / "eia" / "weekly"
COPIES = {"petroleum_weekly.csv": "eia_weekly_petroleum.csv", "gas_storage_weekly.csv": "eia_weekly_gas_storage.csv"}
ENGINE_URL = (
    "https://github.com/vamseeachanta/worldenergydata/blob/main/packages/worldenergydata-eia/"
    "src/worldenergydata/eia/weekly_series.py"
)

CASES = [
    ("US crude stocks excluding SPR, 2026-11-20 to 2026-12-11 (issue #923 example; the tool example)",
     {"feed": "petroleum_weekly", "series": "WCESTUS1", "start_date": "2026-11-20", "end_date": "2026-12-11"}),
    ("Lower 48 working gas in storage, 2026-11-25 to 2026-12-11 (issue #923 gas storage case)",
     {"feed": "gas_storage_weekly", "series": "NW2_EPG0_SWO_R48_BCF", "start_date": "2026-11-25", "end_date": "2026-12-11"}),
    ("US product supplied around a week with no value, 1991-04-26 to 1991-05-10",
     {"feed": "petroleum_weekly", "series": "WRPUPUS2", "start_date": "1991-04-26", "end_date": "1991-05-10"}),
    ("US refinery utilisation, 2020-03-27 to 2020-04-17",
     {"feed": "petroleum_weekly", "series": "WPULEUS3", "start_date": "2020-03-27", "end_date": "2020-04-17"}),
    ("US propane stocks across EIA's 2015-01-02 change of definition, 2014-12-26 to 2015-01-02 (the second reader's case)",
     {"feed": "petroleum_weekly", "series": "WPRSTUS1", "start_date": "2014-12-26", "end_date": "2015-01-02"}),
    ("US propane stocks before the change of definition, 2014-12-05 to 2014-12-26 (propylene at terminals included)",
     {"feed": "petroleum_weekly", "series": "WPRSTUS1", "start_date": "2014-12-05", "end_date": "2014-12-26"}),
    ("US total stocks across the removal of terminal propylene from 2015-01-02",
     {"feed": "petroleum_weekly", "series": "WTTSTUS1", "start_date": "2014-12-26", "end_date": "2015-01-02"}),
]
# Engine refusals (field, message) in this server's wording: "Input refused. <field>: <message>. Correct ...".
REFUSALS = [
    ("an end date after the weeks held (issue #923 out-of-range refusal)",
     {"feed": "petroleum_weekly", "series": "WCESTUS1", "start_date": "2026-12-01", "end_date": "2027-01-01"}),
    ("an end before the start",
     {"feed": "petroleum_weekly", "series": "WCESTUS1", "start_date": "2026-12-12", "end_date": "2026-12-11"}),
]


def outcome(engine, snapshot, sidecar, args):
    r = engine.mcp_tool(dict(args), snapshot=snapshot, today=date(2026, 12, 31))
    if "error" in r:
        raise SystemExit(f"engine refused a good case: {r['error']}")
    entry = sidecar["feeds"][args["feed"]]
    last = entry["last_week_ending"]
    gaps = r["weeks_without_value"]
    warnings = []
    if r["rows"][-1]["week_ending"] == last:
        warnings.append(
            f"The range ends at the last week on file ({last}), released {entry['released_at'][:10]} and "
            f"retrieved {entry['retrieved_at_utc'][:10]}. EIA publishes a new week each week and may revise recent weeks."
        )
    definitions = eia_inventory_definitions(args["series"], r["name"], r["rows"])
    change = EIA_DEFINITION_CHANGES.get(args["series"])
    note = STOCK_NOTES.get(args["series"])
    if change and r["rows"][0]["week_ending"] < change[0]:
        warnings.append(note["crossing" if len(definitions) > 1 else "before"])
    if gaps:
        warnings.append(
            f"{len(gaps)} week(s) in the range have no published value; they are listed in weeks_without_value, not filled."
        )
    src = r["source"]
    return {
        "result": {
            "feed": args["feed"],
            "series": args["series"],
            "series_name": r["name"],
            "unit": r["unit"],
            "start_date": args["start_date"],
            "end_date": args["end_date"],
            "covered": r["covered"],
            "n_weeks": r["row_count"],
            "weeks": r["rows"],
            "weeks_without_value": gaps,
            "inventory_definitions": definitions,
            "source": {
                "publisher": src["publisher"],
                "address": src["address"],
                "release_date": src["release_date"],
                "retrieved_utc": src["retrieved_utc"],
                "last_week_on_file": last,
                "file_sha256": src["file_sha256"],
                "csv_sha256": entry["csv_sha256"],
                "licence": src["licence"],
                "licence_url": src["licence_url"],
            },
        },
        "warnings": warnings,
        "references": [
            f"U.S. Energy Information Administration, bulk file {src['address']}, series {args['series']} "
            f"({r['name']}), released {src['release_date']}",
            f"worldenergydata.eia.weekly_series (engine), {ENGINE_URL}",
        ] + ([note["reference"]] if note else []),
    }


def refused(engine, snapshot, args):
    r = engine.mcp_tool(dict(args), snapshot=snapshot, today=date(2026, 12, 31))
    err = r["error"]
    return f"Input refused. {err['field']}: {err['message']}. Correct the inputs named above and call again."


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path)
    repo = ap.parse_args(argv).worldenergydata.resolve()
    from worldenergydata.eia import weekly_series as engine

    if repo not in Path(engine.__file__).resolve().parents:
        raise SystemExit(f"imported the engine from {engine.__file__}, not from {repo}")
    folder = repo / SNAPSHOT
    for name, copy in COPIES.items():
        if (folder / name).read_bytes() != (ROOT / "mcp-server" / "data" / copy).read_bytes():
            raise SystemExit(f"mcp-server/data/{copy} differs from worldenergydata {SNAPSHOT / name}")
    snapshot = engine.load_snapshot(folder)
    sidecar = json.loads((folder / "_metadata.json").read_text(encoding="utf-8"))
    commit = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    doc = {
        "tool": "eia_weekly_series",
        "review_basis": (
            "Expected values are not the tool's: scripts/mcp/build_eia_weekly_series_golden.py runs the worldenergydata "
            f"engine worldenergydata.eia.weekly_series.mcp_tool on its snapshot data/modules/eia/weekly at {commit[:12]} "
            "and renames its fields (name to series_name, rows to weeks, row_count to n_weeks). Rows and units are EIA's, as published in the bulk files PET.zip (released "
            "2026-12-16) and NG.zip (released 2026-12-17). Refusal texts are the engine's field and message in this "
            "server's wording."
        ),
        "cases": [{"label": label, "arguments": args, "outcome": outcome(engine, snapshot, sidecar, args)}
                  for label, args in CASES]
        + [{"label": label, "arguments": args, "refused": refused(engine, snapshot, args)} for label, args in REFUSALS],
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(doc['cases'])} cases, worldenergydata {commit[:12]}")


if __name__ == "__main__":
    main()
