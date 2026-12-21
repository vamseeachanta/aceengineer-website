"""Conservative PR impact selection; main/nightly always run everything.

Explicit routes also cover file reads that Jest's import graph cannot discover.
Unmapped/shared inputs and unreadable diffs fail open to the full suites.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SMOKE = {
    "python": ["tests/docs/test_routing_surfaces.py"],
    "jest": ["tests/js/theme.test.js"],
}
ROUTES = {
    "scripts/competitor_analysis.py": {"python": ["tests/python/test_competitor_analysis.py"]},
    "scripts/content_sync.py": {"python": ["tests/python/test_content_sync.py"]},
    "scripts/seo/audit.py": {
        "python": ["tests/python/test_seo_audit.py"],
        "jest": ["tests/js/metadata.test.js"],
    },
    "config/seo-audit.json": {
        "python": ["tests/python/test_seo_audit.py"],
        "jest": ["tests/js/metadata.test.js"],
    },
    "assets/js/npv-calculator-engine.js": {
        "jest": [f"tests/js/npv-{name}.test.js" for name in
                 ("calculator", "render", "parity", "browser")],
    },
}


def select(changed, root=ROOT):
    if changed is None:
        return None
    selected = {key: set(value) for key, value in SMOKE.items()}
    for path in changed:
        # Deletions (including rename sources) need full discovery of dependants.
        if not (root / path).is_file():
            return None
        if path in ROUTES:
            for kind, tests in ROUTES[path].items():
                selected[kind].update(tests)
        elif path.startswith(("tests/python/", "tests/docs/")) and Path(path).name.startswith("test_") and path.endswith(".py"):
            selected["python"].add(path)
        elif path.startswith("tests/js/") and path.endswith(".test.js"):
            selected["jest"].add(path)
        else:
            return None
    return {key: sorted(value) for key, value in selected.items()}


def changed_files(event, base):
    if event != "pull_request" or not base:
        return None
    try:
        result = subprocess.run(
            ["git", "diff", "--name-only", "--no-renames", "-z", base, "HEAD", "--"],
            cwd=ROOT, check=True, capture_output=True,
        )
        return result.stdout.decode("utf-8").rstrip("\0").split("\0") if result.stdout else []
    except (subprocess.CalledProcessError, UnicodeError, OSError):
        return None


def command(kind, selection, shard):
    if kind == "python":
        return [sys.executable, "-m", "pytest", *(selection["python"] if selection is not None else ["tests/python", "tests/docs"])]
    cmd = ["node", "node_modules/jest/bin/jest.js", "--config", "scripts/ci/jest.config.cjs", f"--shard={shard}"]
    if selection is not None:
        # A small selection may leave one of the inherited shards empty.
        cmd += ["--passWithNoTests", "--runTestsByPath", *selection["jest"]]
    return cmd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=SMOKE)
    parser.add_argument("--shard", default="1/1")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    selection = select(changed_files(os.environ.get("GITHUB_EVENT_NAME"), os.environ.get("BASE")))
    cmd = command(args.kind, selection, args.shard)
    print(json.dumps({"mode": "full" if selection is None else "touched + smoke", "command": cmd}), flush=True)
    if not args.dry_run:
        return subprocess.call(cmd, cwd=ROOT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
