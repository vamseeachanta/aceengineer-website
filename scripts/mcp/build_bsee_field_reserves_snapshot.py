"""Build the bundled BOEM reserve history snapshot of bsee_field_reserves (issue #918).

Reads the reserve history workbook from a hand-downloaded BOEM archive
(https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip), types and checks every
row with worldenergydata.bsee.fieldreserves_loader.load_history, writes the snapshot
columns with write_field_reserves_snapshot (one row per field and year, values unchanged,
sorted by field and year) and gzips it (no name, no time) to
mcp-server/data/bsee_field_reserves.csv.gz. The sidecar
mcp-server/data/bsee_field_reserves.json holds the archive address and sha256, the
workbook member and its date, the retrieval time, the CSV and gzip sha256, the row count
and the worldenergydata commit. The tool checks both digests on load and fetches nothing.

    curl -o /tmp/hist.zip "https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip"
    uv run --frozen --project ../worldenergydata --python 3.12 python scripts/mcp/build_bsee_field_reserves_snapshot.py \
        --archive /tmp/hist.zip --retrieved 2026-12-31T10:55:00Z --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import subprocess
import zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "mcp-server" / "data"
ADDRESS = "https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip"
TERMS = "https://www.data.boem.gov/Main/HtmlPage.aspx?page=Disclaimer"
LICENCE = ("US Government work (BOEM, US Department of the Interior); 17 U.S.C. 105. BOEM terms: "
           "this data is not for navigational use.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--archive", type=Path, required=True)
    ap.add_argument("--retrieved", required=True, help="UTC time the archive was downloaded, YYYY-MM-DDTHH:MM:SSZ")
    ap.add_argument("--worldenergydata", type=Path, required=True)
    args = ap.parse_args()
    datetime.strptime(args.retrieved, "%Y-%m-%dT%H:%M:%SZ")
    from worldenergydata.bsee.fieldreserves_loader import HISTORY_MEMBER, HISTORY_SHEET, load_history, write_field_reserves_snapshot

    packed = args.archive.read_bytes()
    with zipfile.ZipFile(io.BytesIO(packed)) as archive:
        (member,) = [i for i in archive.infolist() if i.filename == HISTORY_MEMBER]
    history = load_history(packed, retrieved_utc=args.retrieved)
    csv_bytes = write_field_reserves_snapshot(history)
    gz = gzip.compress(csv_bytes, compresslevel=9, mtime=0)
    (DATA / "bsee_field_reserves.csv.gz").write_bytes(gz)
    commit = subprocess.run(["git", "-C", str(args.worldenergydata), "rev-parse", "HEAD"], capture_output=True, text=True,
                            check=True).stdout.strip()
    sidecar = {
        "schema": "bsee_field_reserves_snapshot.v1",
        "builder": "scripts/mcp/build_bsee_field_reserves_snapshot.py",
        "worldenergydata_commit": commit,
        "csv_file": "bsee_field_reserves.csv.gz",
        "csv_sha256": hashlib.sha256(csv_bytes).hexdigest(),
        "gz_sha256": hashlib.sha256(gz).hexdigest(),
        "rows": len(history),
        "fields": int(history["FIELD_NAME_CODE"].nunique()),
        "years": [int(history["YEAR"].min()), int(history["YEAR"].max())],
        "source": {
            "publisher": "Bureau of Ocean Energy Management (BOEM)",
            "dataset": "BOEM reserve history for fields, Gulf of America OCS Region, as of December 31, 2024",
            "address": ADDRESS,
            "member": member.filename,
            "sheet": HISTORY_SHEET,
            "member_modified": "%04d-%02d-%02dT%02d:%02d:%02d" % member.date_time,
            "archive_sha256": hashlib.sha256(packed).hexdigest(),
            "retrieved_utc": args.retrieved,
            "licence": LICENCE,
            "terms_url": TERMS,
        },
    }
    (DATA / "bsee_field_reserves.json").write_text(json.dumps(sidecar, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(history)} rows, {len(gz)} bytes gzipped")


if __name__ == "__main__":
    main()
