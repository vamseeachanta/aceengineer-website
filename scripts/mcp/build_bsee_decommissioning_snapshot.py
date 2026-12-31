"""Snapshot for bsee_decommissioning_estimate (issue #919): the Gulf rows of the BSEE table.

Reads the curated table of worldenergydata (data/modules/cost/curated/abex_observations.csv)
with the engine's own loader, worldenergydata.decommissioning.abex_lookup.load_abex_observations,
which checks it against the sha256 in its manifest and keeps the BSEE (GoM) rows. It writes the
columns the lookup reads, values unchanged, to mcp-server/data/bsee_decommissioning_estimate.csv.gz
and pins the gzip and CSV text by sha256 in mcp-server/data/bsee_decommissioning_estimate.json,
with the manifest's retrieval date and the sha256 of the BSEE archive.

    PYTHONPATH=../worldenergydata/packages/worldenergydata-decommissioning/src \
        python3 scripts/mcp/build_bsee_decommissioning_snapshot.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "mcp-server" / "data"
CSV_FILE = "bsee_decommissioning_estimate.csv.gz"
ABOUT = DATA / "bsee_decommissioning_estimate.json"
COLUMNS = [
    "ASSET_OR_LEASE", "FIELD", "ASSET_CLASS", "SCOPE", "WATER_DEPTH_M", "ASSET_COUNT", "STRUCTURE_TYPE",
    "PIPELINE_KM", "ESTIMATE_USD_MM", "DETERMINISTIC_USD_MM", "PERCENTILE", "TABLE_REFERENCE",
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata.resolve()
    from worldenergydata.decommissioning.abex_lookup import (
        ADDRESS, QUERY_RULES, TERMS, load_abex_observations,
    )

    table = wed / "data" / "modules" / "cost" / "curated" / "abex_observations.csv"
    rows, manifest = load_abex_observations(table)
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(COLUMNS)
    for r in rows:
        cells = [r[c] for c in COLUMNS]
        assert not any("," in c or '"' in c or "\n" in c for c in cells), cells
        writer.writerow(cells)
    text = out.getvalue().encode("utf-8")
    packed = gzip.compress(text, mtime=0)
    (DATA / CSV_FILE).write_bytes(packed)
    about = {
        "about": "Gulf (GoM) rows of the curated BSEE decommissioning table of worldenergydata, the columns read by "
        "worldenergydata.decommissioning.abex_lookup.lookup, values unchanged. Written by "
        "scripts/mcp/build_bsee_decommissioning_snapshot.py.",
        "csv_file": CSV_FILE,
        "gz_sha256": hashlib.sha256(packed).hexdigest(),
        "csv_sha256": hashlib.sha256(text).hexdigest(),
        "rows": len(rows),
        "leases": len({r["ASSET_OR_LEASE"] for r in rows}),
        "columns": COLUMNS,
        "source": {
            "dataset": "BSEE Decommissioning Cost Estimates (mv_decom_cost_totals and related tables)",
            "address": ADDRESS,
            "archive_sha256": manifest["sources"]["decomcost"]["sha256"],
            "query_rules": QUERY_RULES,
            "terms_url": TERMS,
            "licence": "US Government work (BSEE, US Department of the Interior); 17 U.S.C. 105.",
            "retrieved": manifest["retrieved_date"],
            "table": "worldenergydata data/modules/cost/curated/abex_observations.csv",
            "table_sha256": manifest["sha256"],
            "worldenergydata_commit": commit,
        },
    }
    ABOUT.write_text(json.dumps(about, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {CSV_FILE}: {len(rows)} rows, {len(packed)} bytes gzipped")


if __name__ == "__main__":
    main()
