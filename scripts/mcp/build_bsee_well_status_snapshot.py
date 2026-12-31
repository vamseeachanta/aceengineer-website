"""Build the bundled BSEE borehole snapshot of bsee_well_status (issue #917).

Reads 5010.txt from a hand-downloaded BSEE Borehole raw data archive
(https://www.data.bsee.gov/Well/Files/5010delimit.zip), validates every row with
worldenergydata.bsee.borehole_status.load_boreholes, writes the SNAPSHOT_COLUMNS cut
with write_well_status_snapshot (values unchanged), and gzips it (no name, no time) to
mcp-server/data/bsee_well_status.csv.gz. The sidecar mcp-server/data/bsee_well_status.json
holds the archive address and sha256, the member date, the retrieval date, the CSV and
gzip sha256, the row count and the worldenergydata commit. The tool checks both digests
on load and fetches nothing.

    curl -o /tmp/5010delimit.zip https://www.data.bsee.gov/Well/Files/5010delimit.zip
    uv run --frozen --project ../worldenergydata --python 3.12 python scripts/mcp/build_bsee_well_status_snapshot.py \
        --archive /tmp/5010delimit.zip --retrieved 2026-12-31 --worldenergydata ../worldenergydata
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
ADDRESS = "https://www.data.bsee.gov/Well/Files/5010delimit.zip"
TERMS = "https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer"
# The licence text of the worldenergydata fixture source (tests/fixtures/mcp/bsee_well_status.json).
LICENCE = ("US Government work (BSEE, US Department of the Interior); 17 U.S.C. 105. BSEE terms: Working database; errors may exist; "
           "not a legal document; not for navigational use. No explicit licence stated on download page.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--archive", type=Path, required=True)
    ap.add_argument("--retrieved", required=True, help="UTC date the archive was downloaded, YYYY-MM-DD")
    ap.add_argument("--worldenergydata", type=Path, required=True)
    args = ap.parse_args()
    datetime.strptime(args.retrieved, "%Y-%m-%d")
    from worldenergydata.bsee.borehole_status import load_boreholes, write_well_status_snapshot

    packed = args.archive.read_bytes()
    with zipfile.ZipFile(io.BytesIO(packed)) as archive:
        (member,) = [i for i in archive.infolist() if i.filename == "5010.txt"]
        text = archive.read(member).decode("utf-8-sig")
    rows = load_boreholes(io.StringIO(text))
    out = io.StringIO()
    count = write_well_status_snapshot(rows, out)
    csv_bytes = out.getvalue().encode("utf-8")
    gz = gzip.compress(csv_bytes, compresslevel=9, mtime=0)
    (DATA / "bsee_well_status.csv.gz").write_bytes(gz)
    commit = subprocess.run(["git", "-C", str(args.worldenergydata), "rev-parse", "HEAD"], capture_output=True, text=True,
                            check=True).stdout.strip()
    sidecar = {
        "schema": "bsee_well_status_snapshot.v1",
        "builder": "scripts/mcp/build_bsee_well_status_snapshot.py",
        "worldenergydata_commit": commit,
        "csv_file": "bsee_well_status.csv.gz",
        "csv_sha256": hashlib.sha256(csv_bytes).hexdigest(),
        "gz_sha256": hashlib.sha256(gz).hexdigest(),
        "rows": count,
        "source": {
            "dataset": "BSEE Borehole raw data (5010.txt)",
            "address": ADDRESS,
            "member": member.filename,
            "member_modified": "%04d-%02d-%02dT%02d:%02d:%02d" % member.date_time,
            "retrieved": args.retrieved,
            "archive_sha256": hashlib.sha256(packed).hexdigest(),
            "licence": LICENCE,
            "terms_url": TERMS,
        },
    }
    (DATA / "bsee_well_status.json").write_text(json.dumps(sidecar, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {count} rows, {len(gz)} bytes gzipped")


if __name__ == "__main__":
    main()
