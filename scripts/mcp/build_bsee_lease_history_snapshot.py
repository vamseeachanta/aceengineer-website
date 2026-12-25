"""Write the lease records of bsee_lease_history from one BOEM retrieval run.

    mcp-server/data/bsee_lease_history.jsonl.gz  the records, one line for each lease
    mcp-server/data/bsee_lease_history.json      sha256, source archives, retrieval time, coverage

The ten BOEM members that the engine reads hold 79 MB, too much to bundle. The snapshot holds a subset:
every lease on a block that has a lease in force, or that is in BOEM's deepwater qualified field list. For
each of those leases every record is kept, with its record number in the BOEM member, so a history is either
complete or absent. Only the columns that the engine reads are kept; their text is unchanged.

Line 1 of the records maps each company number to its names. Line 2 maps each covered block to its leases.
Each further line is [lease, records of each member in MEMBERS order, owner-group shares].

The script reads a run folder written by worldenergydata.bsee.boem_lease_fetch.fetch_boem_lease_archives and
uses no network. It stops unless worldenergydata lease_history returns the same rows from the snapshot as
from the full archives, for every lease and every block. From the repository root, with a clean
worldenergydata checkout of main:

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_bsee_lease_history_snapshot.py --worldenergydata ../worldenergydata --run RUN_FOLDER
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

from worldenergydata.bsee import boem_lease_history as engine

DATA = Path(__file__).resolve().parents[2] / "mcp-server" / "data"
RECORDS = "bsee_lease_history.jsonl.gz"
SIDECAR = "bsee_lease_history.json"
IN_FORCE = ("DSO", "OPERNS", "PRIMRY", "PROD", "SOP", "UNIT")
COMPANIES = "SerialRegRawData/mv_serreg_companies.txt"
ASSIGNS = "SerialRegRawData/mv_serreg_lease_owner_assigns.txt"
GROUPS = "SerialRegRawData/mv_serreg_lease_owner_groups.txt"
LAB = "LABRawData/mv_lease_area_block.txt"
DEEP = "DeepQualRawData/mv_deep_water_field_leases.txt"
# Columns that the engine reads, without LEASE_NUMBER, for each member that is indexed by lease.
MEMBERS = {
    "SerialRegRawData/mv_serreg_leases.txt":
        ("LEASE_EFF_DATE", "LEASE_EXPT_EXPIR", "LEASE_STATUS_CD", "SALE_NUMBER", "SALE_DATE"),
    "SerialRegRawData/mv_serreg_lease_owners.txt":
        ("SEELEASEFILE", "ASSIGNMENTPERCENTAGE", "ASGNEDAPPRDATE", "OWNER_ALIQUOT_CD", "ASGN_EFF_DATE", "MMS_COMPANY_NUM"),
    "LeaseOwnerRawData/mv_lease_owners_main.txt":
        ("MMS_COMPANY_NUM", "BUS_ASC_NAME", "ASGN_STATUS_CODE", "OWNER_ALIQUOT_CD", "ASSGN_APRV_DATE", "ASSGN_TERM_DATE",
         "ASSIGNMENT_PCT", "ASSGN_EFF_DATE"),
    "SerialRegRawData/mv_serreg_lease_owner_remarks.txt":
        ("OWNER_ALIQUOT_CD", "ASGN_EFF_DATE", "MMS_COMPANY_NUM", "ASGN_APRV_DATE", "ASSIGNMENT_PCT", "OWNER_ALQT_DESC"),
    GROUPS: ("ASGN_APRV_DATE", "SN_OWNER_GRP", "ASGN_EFF_DATE", "OWNER_ALQT_DESC"),
    "SerialRegRawData/mv_serreg_remarks.txt": ("REMARK_DATE", "REMARK"),
    LAB: ("AREA_CODE", "BLOCK_NUM", "LEASE_STATUS_CD", "LEASE_EFF_DATE", "LEASE_EXPIR_DATE"),
    DEEP: ("FLD_NICK_NAME", "AREA_CODE", "BLOCK_NUMBER", "BUS_ASC_NAME", "FIELD_NAME_CODE", "FLD_DISCVR_DATE", "FLD_FIRST_PROD",
           "LEASE_QLFY_DATE", "FIRST_PROD_DATE", "FLD_LSE_EXPIR_DT"),
}
COMPANY_COLUMNS = ("MMS_START_DATE", "BUS_ASC_NAME")
ASSIGN_COLUMNS = ("SN_OWNER_GRP_FK", "MMS_COMPANY_NUM", "ASSIGNMENT_PCT")


class SnapshotSource(engine.BoemLeaseSource):
    """The bundled records as a source for the worldenergydata engine, with their BOEM record numbers."""

    def __init__(self, data: Path = DATA) -> None:
        about = json.loads((data / SIDECAR).read_text(encoding="utf-8"))
        packed = (data / RECORDS).read_bytes()
        if hashlib.sha256(packed).hexdigest() != about["records_sha256"]:
            raise ValueError(f"{RECORDS} does not match its recorded sha256")
        companies, self.blocks, *leases = map(json.loads, gzip.decompress(packed).decode("utf-8").splitlines())
        rows = {member: [] for member in engine.MEMBER_COLUMNS}

        def add(member, columns, record, **key):
            rows[member].append(engine.SourceRow(member, record[0], key | dict(zip(columns, record[1:]))))

        for number, entries in companies.items():
            for record in entries:
                add(COMPANIES, COMPANY_COLUMNS, record, MMS_COMPANY_NUM=number)
        for lease, members, shares in leases:
            for (member, columns), records in zip(MEMBERS.items(), members):
                for record in records:
                    add(member, columns, record, LEASE_NUMBER=lease)
            for record in shares:
                add(ASSIGNS, ASSIGN_COLUMNS, record)
        self.root = Path("snapshot")
        self.leases = [lease for lease, *_ in leases]
        self.about = about
        self._rows = {member: sorted(found, key=lambda r: r.ordinal) for member, found in rows.items()}
        self._digests = {member: entry["sha256"] for member, entry in about["members"].items()}
        self._by_lease = {}


def select(full):
    """Covered blocks as BOEM writes them, and all leases on them."""
    on_block = defaultdict(set)
    covered = set()
    for member, column in ((LAB, "BLOCK_NUM"), (DEEP, "BLOCK_NUMBER")):
        for row in full.rows(member):
            place = (row.values["AREA_CODE"].strip(), row.values[column].strip())
            on_block[place].add(row.values["LEASE_NUMBER"].strip())
            if member == DEEP or row.values["LEASE_STATUS_CD"].strip() in IN_FORCE:
                covered.add(place)
    blocks = {f"{area} {int(block)}": sorted(on_block[area, block]) for area, block in covered if block.isdigit()}
    return covered, dict(sorted(blocks.items())), sorted(set().union(*(on_block[place] for place in covered)))


def pack(full, blocks, leases):
    shares = defaultdict(list)
    for row in full.rows(ASSIGNS):
        shares[row.values["SN_OWNER_GRP_FK"].strip()].append(row)

    def cut(row, columns):
        return [row.ordinal, *(row.values[c] for c in columns)]

    used, lines = set(), []
    for lease in leases:
        members = [full.by_lease(member).get(lease, []) for member in MEMBERS]
        groups = dict.fromkeys(row.values["SN_OWNER_GRP"].strip() for row in full.by_lease(GROUPS).get(lease, []))
        mine = [row for group in groups for row in shares[group]]
        used |= {r.values["MMS_COMPANY_NUM"].strip() for r in [*mine, *(r for m in members for r in m)] if "MMS_COMPANY_NUM" in r.values}
        lines.append([lease, [[cut(r, c) for r in rows] for rows, c in zip(members, MEMBERS.values())],
                      [cut(r, ASSIGN_COLUMNS) for r in mine]])
    companies = defaultdict(list)
    for row in full.rows(COMPANIES):
        if row.values["MMS_COMPANY_NUM"].strip() in used:
            companies[row.values["MMS_COMPANY_NUM"].strip()].append(cut(row, COMPANY_COLUMNS))
    text = "".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n" for x in (companies, blocks, *lines))
    return gzip.compress(text.encode("utf-8"), 9, mtime=0), len(text.encode("utf-8"))


def check(full, snapshot):
    """The engine must return the same rows from the snapshot as from the full archives."""
    ours, theirs = engine._Builder(snapshot), engine._Builder(full)
    for lease in snapshot.leases:  # the rows of each lease, also of leases that BOEM numbers without a letter
        if ours.build(lease) != theirs.build(lease) or not ours.build(lease):
            sys.exit(f"{lease}: rows from the snapshot differ from the full archives")
    for place, leases in snapshot.blocks.items():
        if full.leases_on_block(*place.split()) != leases or snapshot.leases_on_block(*place.split()) != leases:
            sys.exit(f"{place}: leases differ from the full archives")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path)
    ap.add_argument("--run", required=True, type=Path, help="folder with the four BOEM archives and manifest.json")
    args = ap.parse_args(argv)
    repo = args.worldenergydata.resolve()

    def git(*words):
        return subprocess.run(["git", "-C", str(repo), *words], check=True, capture_output=True, text=True).stdout.strip()

    if git("status", "--porcelain", "--untracked-files=no") or git("rev-parse", "HEAD") != git("rev-parse", "origin/main"):
        sys.exit("use a clean worldenergydata checkout of origin/main")
    if repo not in Path(engine.__file__).resolve().parents:
        sys.exit(f"imported worldenergydata from {engine.__file__}, not from {repo}")

    manifest = json.loads((args.run / "manifest.json").read_text(encoding="utf-8"))
    for entry in manifest["archives"].values():
        if hashlib.sha256((args.run / entry["file"]).read_bytes()).hexdigest() != entry["sha256"]:
            sys.exit(f"{entry['file']} does not match manifest.json")
    full = engine.BoemLeaseSource(args.run)
    if full.missing_members():
        sys.exit(f"missing members: {full.missing_members()}")
    covered, blocks, leases = select(full)
    packed, size = pack(full, blocks, leases)
    about = {
        "schema": "bsee_lease_history_snapshot.v1",
        "dataset": "BOEM lease owner, serial register, lease area block and deepwater qualified field raw files",
        "publisher": "Bureau of Ocean Energy Management (BOEM), US Department of the Interior",
        "licence": "US federal government public data",
        "terms_urls": manifest["terms_urls"],
        "retrieved_utc": manifest["retrieved_utc"],
        "archives": {name: {"source_url": entry["source_url"], "sha256": entry["sha256"]} for name, entry in manifest["archives"].items()},
        "members": {
            member: {"sha256": full.digest(member), "data_rows": len(full.rows(member))} for member in engine.MEMBER_COLUMNS
        },
        "coverage": {
            "rule": "Every lease on a block that has a lease in force, or that is in BOEM's deepwater qualified field list, on the retrieval date",
            "in_force_status_codes": list(IN_FORCE),
            "blocks": len(covered),
            "numbered_blocks": len(blocks),
            "leases": len(leases),
            "leases_in_source": len(full.by_lease(LAB).keys() | full.by_lease(DEEP).keys()),
        },
        "records_file": RECORDS,
        "records_sha256": hashlib.sha256(packed).hexdigest(),
        "records_bytes_unpacked": size,
        "worldenergydata_commit": git("rev-parse", "HEAD"),
    }
    (DATA / RECORDS).write_bytes(packed)
    (DATA / SIDECAR).write_text(json.dumps(about, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    check(full, SnapshotSource())
    print(f"wrote {about['coverage']}, {len(packed)} bytes packed, {size} unpacked")


if __name__ == "__main__":
    main()
