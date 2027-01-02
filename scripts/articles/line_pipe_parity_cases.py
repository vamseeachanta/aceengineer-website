"""Record Python lookup answers for the JavaScript parity test.

Runs digitalmodel's ``line_pipe_table.lookup`` (pull request #9696; standard
library only) on a fixed set of points and writes
``tests/js/fixtures/line-pipe-table-parity.json``. The Jest test
``tests/js/line-pipe-table-parity.test.js`` asks ``assets/js/line-pipe-table-v1.js``
the same questions and compares every field.

Points (fixed seed, so the file is reproducible):
* every table size at three grid loads (listed);
* table sizes at random loads in range (interpolated in load, exact walls);
* random outside diameters between NPS 2 and 48 (interpolated in diameter);
* both D/t limits, sizes and loads beyond the table, and unknown grades.

Usage (website root):
    python scripts/articles/line_pipe_parity_cases.py DIGITALMODEL_ROOT
"""

from __future__ import annotations

import importlib.util
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "line-pipe-table-parity.json"
MODULE = "src/digitalmodel/structural/analysis/line_pipe_table.py"


def load_module(dm_root: Path):
    spec = importlib.util.spec_from_file_location("line_pipe_table", dm_root / MODULE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main(dm_root: str) -> None:
    lpt = load_module(Path(dm_root))
    table = lpt.load_table()
    rng = random.Random(9696)
    grades = list(table["grades"])
    sizes = table["sizes"]
    p, d = table["pressures_mpa"], table["depths_m"]
    queries = []
    for k, size in enumerate(sizes):  # listed
        queries.append(dict(grade=grades[k % len(grades)], pressure_mpa=p[(3 * k) % len(p)],
                            depth_m=d[(5 * k) % len(d)], nps=size["nps"]))
    queries += [
        dict(grade="X65 (worked)", pressure_mpa=30.0, depth_m=1500.0, nps=12),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, nps=12),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, od_mm=300.0),
        dict(grade="X80", pressure_mpa=30.0, depth_m=10.0, nps=12),
        dict(grade="B", pressure_mpa=30.0, depth_m=10.0, nps=12),
    ]
    for _ in range(90):  # table sizes, random loads
        queries.append(dict(grade=rng.choice(grades), pressure_mpa=round(rng.uniform(1, 50), 3),
                            depth_m=round(rng.uniform(10, 3000), 1), nps=rng.choice(sizes)["nps"]))
    for _ in range(110):  # any outside diameter in range
        queries.append(dict(grade=rng.choice(grades), pressure_mpa=round(rng.uniform(1, 50), 3),
                            depth_m=round(rng.uniform(10, 3000), 1),
                            od_mm=round(rng.uniform(60.325, 1219.2), 2)))
    for _ in range(20):  # between sizes at grid loads
        queries.append(dict(grade=rng.choice(grades), pressure_mpa=rng.choice(p), depth_m=rng.choice(d),
                            od_mm=round(rng.uniform(60.325, 1219.2), 2)))
    queries += [  # outside the table
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, od_mm=50.0),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, od_mm=1300.0),
        dict(grade="X65", pressure_mpa=0.5, depth_m=500.0, nps=12),
        dict(grade="X65", pressure_mpa=60.0, depth_m=500.0, nps=12),
        dict(grade="X65", pressure_mpa=15.0, depth_m=5.0, nps=12),
        dict(grade="X65", pressure_mpa=15.0, depth_m=3500.0, od_mm=500.0),
        dict(grade="X100", pressure_mpa=15.0, depth_m=500.0, nps=12),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, nps=13),
        dict(grade="X65", pressure_mpa=1.0, depth_m=10.0, nps=2),
        dict(grade="X65", pressure_mpa=1.1, depth_m=10.0, nps=2.5),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, nps=40),
        dict(grade="X65", pressure_mpa=15.0, depth_m=500.0, od_mm=1000.0),
    ]
    cases = []
    for i, q in enumerate(queries):
        args = {k: v for k, v in q.items() if k in ("nps", "od_mm")}
        answer = lpt.lookup(q["grade"], q["pressure_mpa"], q["depth_m"], table=table, **args)
        answer.pop("direct", None)
        if i >= 40:  # keep the file small: the verdicts stay, the per-wall values are load x k
            answer.pop("utilisation", None)
            answer.pop("walls", None)
        cases.append({"query": q, "answer": answer})
    counts = {}
    for c in cases:
        counts[c["answer"]["status"]] = counts.get(c["answer"]["status"], 0) + 1
    OUT.write_text(json.dumps({
        "made_by": "scripts/articles/line_pipe_parity_cases.py",
        "python_module": MODULE,
        "counts": counts,
        "cases": cases,
    }, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(len(cases), counts)


if __name__ == "__main__":
    main(sys.argv[1])
