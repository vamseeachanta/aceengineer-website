"""Split the digitalmodel line pipe wall table into small files for the web page.

Input: ``line_pipe_table.json.gz`` from digitalmodel pull request #9696
(``src/digitalmodel/structural/analysis/data/``). Output, in
``assets/data/line-pipe-table-v1/``:

* ``index.json``: checks, grades, sizes and walls, load grids and the source;
* one file per grade with the required walls and the per-unit-load
  utilisations for that grade only.

The page loads ``index.json`` and one grade file when the reader first uses
the tool, so a reader downloads about one tenth of the table. Values are copied
unchanged: required walls stay integers in 1e-7 mm and utilisation factors keep
every digit, so the JavaScript lookup gives the same answers as the Python one.

Usage (website root):
    python scripts/articles/line_pipe_web_table.py PATH/line_pipe_table.json.gz COMMIT
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "assets" / "data" / "line-pipe-table-v1"
SOURCE_PR = "https://github.com/vamseeachanta/digitalmodel/pull/9696"


def slug(grade: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", grade.lower()).strip("-")


def write(path: Path, data) -> int:
    text = json.dumps(data, separators=(",", ":"), allow_nan=False)
    path.write_text(text + "\n", encoding="utf-8")
    return len(text) + 1


def main(src: str, commit: str) -> None:
    raw = Path(src).read_bytes()
    table = json.loads(gzip.decompress(raw))
    grades = list(table["grades"])
    OUT.mkdir(parents=True, exist_ok=True)
    index = {
        "format": "line-pipe-web/1",
        "source": {
            "table_format": table["format"],
            "built_by": table["built_by"],
            "pull_request": SOURCE_PR,
            "commit": commit,
            "sha256_gz": hashlib.sha256(raw).hexdigest(),
            "made_by": "scripts/articles/line_pipe_web_table.py",
        },
        "basis": table["basis"],
        "units": table["units"],
        "required_scale": table["required_scale"],
        "checks": table["checks"],
        "grades": {g: {**table["grades"][g], "file": slug(g) + ".json"} for g in grades},
        "sizes": table["sizes"],
        "pressures_mpa": table["pressures_mpa"],
        "depths_m": table["depths_m"],
        "grid_test": table["grid_test"],
    }
    sizes = {"index.json": write(OUT / "index.json", index)}
    for g, grade in enumerate(grades):
        def pick(series):
            return [None if per is None else [size[g] for size in per] for per in series]

        data = {
            "grade": grade,
            "required": pick(table["required"]),
            "k_per_unit_load": pick(table["k_per_unit_load"]),
        }
        sizes[slug(grade) + ".json"] = write(OUT / (slug(grade) + ".json"), data)
    print(json.dumps({"files": sizes, "total_bytes": sum(sizes.values())}, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:3])
