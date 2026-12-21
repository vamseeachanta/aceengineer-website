"""Run Jest against the offline CI build, or check the two shards by discovery."""

import argparse
import json
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JEST = ["node", "node_modules/jest/bin/jest.js"]

# Keep new suites on PRs by default. Only defer measured slow files.
SLOW = (
    "tests/js/commercial-copy.test.js",
    "tests/js/mcp-properties.test.js",
    "tests/js/mcp-report.test.js",
    "tests/js/metadata.test.js",
)


def ci_config():
    config = json.loads((ROOT / "package.json").read_text())["jest"]
    if config.pop("globalSetup", None) != "<rootDir>/tests/setup/build.js":
        raise SystemExit("Review the new Jest prerequisite before reusing dist")
    return ["--config", json.dumps(config)]


def discover(args=()):
    output = subprocess.check_output(
        [*JEST, *args, "--listTests", "--runInBand", "--json"], cwd=ROOT
    )
    return [Path(file).relative_to(ROOT).as_posix() for file in json.loads(output)]


def shard_args(shard, full):
    # Jest --listTests normalizes repeated paths and can silently omit stale ones.
    if len(set(SLOW)) != len(SLOW) or not set(SLOW).issubset(full):
        raise SystemExit("Check the slow Jest paths for duplicates or unregistered files")
    paths = SLOW if shard == "slow" else [path for path in full if path not in SLOW]
    if not paths:
        raise SystemExit(f"Empty Jest shard: {shard}")
    return ["--runTestsByPath", *paths]


def verify(full, fast, slow):
    counts = Counter(fast + slow)
    missing = sorted(set(full) - counts.keys())
    extra = sorted(counts.keys() - set(full))
    duplicates = sorted(path for path, count in counts.items() if count > 1)
    if not fast or not slow or duplicates or counts != Counter(full):
        raise SystemExit(
            f"Invalid Jest split: fast={len(fast)}, slow={len(slow)}, "
            f"missing={missing}, unexpected={extra}, duplicates={duplicates}"
        )
    print(f"Jest files: {len(fast)} fast + {len(slow)} slow = {len(full)} full, no overlap")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("fast", "slow", "full", "check"))
    mode = parser.parse_args().mode
    args = ci_config()
    if mode != "full":
        full = discover()
        if mode == "check":
            fast = discover(args + shard_args("fast", full))
            slow = discover(args + shard_args("slow", full))
            verify(full, fast, slow)
            return
        args += shard_args(mode, full)
    raise SystemExit(subprocess.call([*JEST, *args], cwd=ROOT))


if __name__ == "__main__":
    main()
