"""Extract the article's reviewed examples from BSEE Pipeline Permits and Locations.

Run with two local archives from https://www.data.bsee.gov/Main/RawData.aspx
(PipePermRawData.zip, PipeLocRawData.zip). Read only the 31 Dec 2026 snapshot.
Segment and submittal numbers are paired by manual review of the service, not
by a keyword search. A submittal may describe several *different* pipes.
"""

import csv
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

PERMITS = "cb6d6ead09e0811a580fffaf0a36b0c71125174c9ecae879c9c14ca56d9c9504"
LOCATIONS = "77400a31b9a7f0607baa56b396dde33bd60cadaab7b2757d61763dd9acfd13c0"
# BLKO well stream to host, processed product with explicit export service,
# water with explicit injection service, gas lift / injection, then two
# matched pipe-in-pipe pairs from submittal 16489357 (east and west).
EXAMPLES = {
    "production": [(17229, 16327117), (17230, 16327117), (17139, 16321470), (20170, 14722562)],
    "gas": [(16124, 16337634), (13632, 16632099), (19659, 16653043), (13359, 581691740)],
    "oil": [(16123, 16328572), (19658, 16653102), (13943, 547319082), (16329, 16421276)],
    "water": [(14691, 16335620), (16134, 16370112), (16091, 16310482), (15279, 16243529)],
    # INJ is already unambiguous in the product dictionary.
    "lift": [(6802, None), (12615, 15926844), (11682, 16014281), (11692, 16154111), (17231, 16327117)],
    "inner": [(18295, 16489357), (18735, 16489357)],
    "carrier": [(18296, 16489357), (18736, 16489357)],
}


# Manual transcription of the *proposed* main-line sections (inches).
# BSEE ROW 26047 PDF p.21 and 26048 PDF p.19, both Table 11.
# Preserve all thicknesses and their precision. Do not assign any one of
# them to the point at maximum depth or describe them as measured values.
FILED = {
    19658: ("1.219 / 1.125 / 1.000", "X65"),
    19659: ("0.875 / 0.752", "X65"),
}


def rows(archive, name):
    with archive.open(name) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="latin1"))


def extract(permits, locations):
    for file, expected in [(permits, PERMITS), (locations, LOCATIONS)]:
        if hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            raise ValueError("Different snapshot. Review segment and service evidence before updating.")
    with zipfile.ZipFile(permits) as archive:
        segments = {int(r["SEGMENT_NUM"]): r for r in rows(archive, "PipePermRawData/mv_pipeperm_segments.txt")}
        approved = {(r["SEGMENT_NUM"], r["SUBMITTAL_ID"]) for r in
                    rows(archive, "PipePermRawData/mv_pipeperm_submittals.txt") if r["CURRENT_STATUS"] == "APPROVE"}
    with zipfile.ZipFile(locations) as archive:
        installed = {r["SEGMENT_NUM"] for r in rows(archive, "PipeLocRawData/mv_pipelinelocation.txt")
                     if r["ASBUILT_FLAG"] == "Y"}
    records = {}
    for use, pairs in EXAMPLES.items():
        records[use] = []
        for segment, submittal in pairs:
            row = segments[segment]
            if (str(segment) not in installed or row["STATUS_CODE"] != "ACT" or not row["INIT_HS_DT"]
                    or row["R_REGION_CODE"] != "G" or int(row["MAX_WTR_DPTH"]) <= 0 or int(row["MAOP_PRSS"]) <= 0
                    or (submittal and (str(segment), str(submittal)) not in approved)):
                raise ValueError(f"Review segment {segment}")
            wall, grade = FILED.get(segment, (None, None))
            records[use].append(dict(segment=segment, product=row["PROD_CODE"], size=row["PPL_SIZE_CODE"] or None,
                                     wall=wall, grade=grade, depth_ft=int(row["MAX_WTR_DPTH"]),
                                     maop_psi=int(row["MAOP_PRSS"]), submittal=submittal))
    return records


if __name__ == "__main__":
    output = Path(__file__).resolve().parents[2] / "assets/data/line-pipe-bsee-v1.json"
    output.write_text(json.dumps(extract(*map(Path, sys.argv[1:])), indent=2) + "\n")
