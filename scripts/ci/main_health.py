#!/usr/bin/env python3.12
"""Report main and its latest nightly run as JSON. 20 Dec 2026.

Usage: python3.12 scripts/ci/main_health.py [--dry-run]
Both modes read only. The UTC log goes to stdout. Exit 0 only for verified green.
"""

import json
import re
import subprocess
import sys
import tempfile
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from pathlib import Path

REPO = "vamseeachanta/aceengineer-website"
REQUIRED = set("ci.yml".split())
NIGHTLY = "nightly-rebuild.yml"
FAILED = re.compile(
    r"(?:FAILED|ERROR|FAIL)\s+((?:tests|src)/[^\s]+)|" r"(?:not ok \d+ - |● )([^\r\n]+)"
)


def lock_path():
    # A separate empty file, so a held lock never blocks Python reading this script.
    return Path(tempfile.gettempdir()) / "aceengineer-main-health.lock"


def lock_check(file):
    try:
        import fcntl
    except ImportError:
        import msvcrt

        file.seek(0)
        msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)


def api(endpoint, *options):
    return subprocess.run(
        ["gh", "api", f"repos/{REPO}/{endpoint}", *options],
        capture_output=True,
        check=True,
        timeout=60,
    ).stdout.decode(errors="replace")


def inspect_run(run, problems, tests):
    name = Path(run["path"]).name
    if run["status"] == "completed" and run["conclusion"] == "success":
        return
    problems.append(f"{name} #{run['id']} {run['conclusion'] or run['status']}")
    if run["conclusion"] != "failure":
        return
    jobs = api(
        f"actions/runs/{run['id']}/jobs?per_page=100",
        "--paginate",
        "--jq",
        '.jobs[] | select(.conclusion == "failure") | .id',
    )
    for job in jobs.split():
        try:
            log = api(f"actions/jobs/{int(job)}/logs")
        except subprocess.SubprocessError:
            problems.append(f"job {job} log unavailable")
            continue
        clean = re.sub(r"\x1b\[[0-9;]*m", "", log)
        tests.update(a or b.strip() for a, b in FAILED.findall(clean))


def main():
    now = datetime.now(UTC)
    report = {"time": now.isoformat(), "commit": None, "nightly_commit": None}
    problems, tests = [], set()
    with ExitStack() as stack:
        try:
            if sys.argv[1:] not in ([], ["--dry-run"]):
                raise ValueError
            lock_check(stack.enter_context(open(lock_path(), "ab")))
            head = api("commits/main", "--jq", ".sha").strip()
            if not re.fullmatch("[0-9a-f]{40}", head):
                raise ValueError
            report["commit"] = head
            pushes = json.loads(
                api(f"actions/runs?branch=main&event=push&head_sha={head}&per_page=100")
            )
            missing = REQUIRED.copy()
            for run in pushes["workflow_runs"]:
                if run["head_sha"] == head and run["event"] == "push":
                    missing.discard(Path(run["path"]).name)
                    inspect_run(run, problems, tests)
            problems.extend(f"{name} missing" for name in sorted(missing))
            nights = json.loads(
                api(
                    f"actions/workflows/{NIGHTLY}/runs?branch=main&event=schedule&per_page=1"
                )
            )["workflow_runs"]
            if not nights:
                problems.append("nightly missing")
            else:
                night = nights[0]
                report["nightly_commit"] = night["head_sha"]
                if now - datetime.fromisoformat(night["created_at"]) > timedelta(
                    hours=36
                ):
                    problems.append("nightly overdue")
                inspect_run(night, problems, tests)
            if head != api("commits/main", "--jq", ".sha").strip():
                problems.append("main changed during check")
        except (
            OSError,
            subprocess.SubprocessError,
            KeyError,
            TypeError,
            ValueError,
        ) as exc:
            problems.append(f"verification error ({type(exc).__name__})")
    report.update(healthy=not problems, problems=problems, failing_tests=sorted(tests))
    print(json.dumps(report))
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
