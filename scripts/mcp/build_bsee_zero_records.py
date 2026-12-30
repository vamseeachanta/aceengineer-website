"""List the lease and field groups whose BSEE OGOR-A records for a year total zero.

mcp-server/data/bsee_annual_production.csv holds only groups with a non-zero oil, gas or
water total. A group that operators reported with zero volumes is therefore absent from it,
and cannot be told from a group with no record. This script reads the same public yearly
files and writes the missing groups:

    mcp-server/data/bsee_zero_production.csv   lease, field, year, number of monthly records
    mcp-server/data/bsee_zero_production.json  file, sha256 and retrieval time of each source

It never changes the production table. Download the 22 yearly files named in
bsee_annual_production.json into one directory first, then from the repository root:

    python3 scripts/mcp/build_bsee_zero_records.py --files DIR --retrieved 2026-12-19T18:34:07Z

For the part year, only the months that the production table covers are read. The script stops
if a downloaded file has volumes for a group that the production table lacks: BSEE has then
changed the data, and the production table needs a refresh first.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import zipfile
from collections import defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "mcp-server" / "data"


def read_groups(path: Path, first_month: str, last_month: str) -> dict[tuple[str, str], list[int]]:
    """Record count and oil, gas and water totals by (lease, field) in one OGOR-A zip."""
    groups: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0, 0])
    missing = {str(month) for month in range(int(first_month), int(last_month) + 1)}
    with zipfile.ZipFile(path) as archive:
        (name,) = archive.namelist()
        with archive.open(name) as raw:
            for row in csv.reader(io.TextIOWrapper(raw, "latin-1")):
                month = row[2].strip()
                if not first_month <= month <= last_month:
                    continue
                missing.discard(month)
                group = groups[(row[0].strip(), row[13].strip())]
                group[0] += 1
                for i, cell in enumerate(row[5:8], start=1):
                    group[i] += int(cell.strip() or 0)
    if missing:
        raise SystemExit(f"{path.name}: missing OGOR-A months {', '.join(sorted(missing))}")
    return groups


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--files", type=Path, required=True)
    parser.add_argument("--retrieved", required=True, help="UTC time of the download, YYYY-MM-DDTHH:MM:SSZ")
    parser.add_argument("--out", type=Path, default=DATA)
    args = parser.parse_args()

    table = json.loads((DATA / "bsee_annual_production.json").read_text())
    known = defaultdict(set)
    with (DATA / "bsee_annual_production.csv").open() as lines:
        for row in csv.DictReader(lines):
            known[row["year"]].add((row["lease"], row["field"]))

    rows, years = [], {}
    for year, source in table["years"].items():
        path = args.files / source["file"]
        groups = read_groups(path, source["first_month"], source["last_month"])
        for (lease, field), (records, *volumes) in groups.items():
            if (lease, field) in known[year] or not (lease or field):
                continue
            if any(volumes):
                raise SystemExit(f"{year}: {lease or '-'}/{field or '-'} has volumes that the production table lacks")
            rows.append((lease, field, year, records))
        years[year] = {
            "file": source["file"],
            "source_url": source["source_url"],
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "retrieved_utc": args.retrieved,
        }
        print(year, "zero groups", sum(r[2] == year for r in rows))

    text = "lease,field,year,records\n" + "".join(f"{a},{b},{c},{d}\n" for a, b, c, d in sorted(rows))
    (args.out / "bsee_zero_production.csv").write_text(text, newline="\n")
    (args.out / "bsee_zero_production.json").write_text(json.dumps({
        "dataset": "BSEE OGOR-A lease and field groups whose records for the year total zero oil, gas and water",
        "publisher": table["publisher"],
        "licence": table["licence"],
        "rows": len(rows),
        "csv_sha256": hashlib.sha256(text.encode()).hexdigest(),
        "years": years,
    }, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    main()
