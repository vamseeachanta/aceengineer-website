"""Exercise CI selection with the installed runners, without launching a browser."""

import json
import os
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]


def listing(tool, *args, **env):
    return subprocess.check_output(
        [ROOT / "node_modules/.bin" / tool, *args],
        cwd=ROOT,
        env={**os.environ, **env},
        text=True,
        timeout=60,
    ).splitlines()


def test_shards_partition_jest_discovery():
    jobs = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())["jobs"]
    js = jobs["javascript"]
    assert js["needs"] == jobs["visual"]["needs"] == "build"
    shards = js["strategy"]["matrix"]["shard"]
    assert len(shards) > 1
    assert shards == list(range(1, len(shards) + 1))
    args = ["--listTests", "--runInBand"]
    expected = listing("jest", *args)
    parts = [
        listing("jest", *args, "--config", "scripts/ci/jest.config.cjs", f"--shard={i}/{len(shards)}")
        for i in shards
    ]
    assert all(parts)
    assert sorted(file for part in parts for file in part) == sorted(expected)
    # The slowest suites start on separate runners, even after a timing refresh.
    times = json.loads((ROOT / "scripts/ci/jest-times.json").read_text())

    def duration(file):
        return times.get(Path(file).relative_to(ROOT).as_posix(), 1000)

    first = sorted(duration(part[0]) for part in parts)
    assert first == sorted(map(duration, expected))[-len(parts):]
    totals = [sum(map(duration, part)) for part in parts]
    assert max(totals) - min(totals) <= max(first)


def test_visual_selection(tmp_path):
    def collect(*paths):
        diff = tmp_path / "files"
        diff.write_bytes(b"".join(os.fsencode(path) + b"\0" for path in paths))
        return listing(
            "playwright", "test", "--list", "--reporter=list",
            VISUAL_CHANGED_FILES=str(diff) if paths else "",
        )

    def screenshots(lines):
        return [line for line in lines if "pages.spec.js:" in line]

    nightly = yaml.safe_load((ROOT / ".github/workflows/nightly-rebuild.yml").read_text())
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"
    full = collect()
    shots = screenshots(full)
    assert len(shots) == len(list((ROOT / "tests/visual/__screenshots__").glob("*/*.png"))) > 0
    assert any("every built page" in line for line in full)
    shared = collect("content/partials/nav.html")
    assert screenshots(shared) == shots
    assert not any("every built page" in line for line in shared)
    unrelated = collect("docs/guide.md", "mcp-server/server.js")
    assert not screenshots(unrelated)
    assert any("navigation.spec.js:" in line for line in unrelated)
    # Include both paths of a rename, a generated page and the custom 404.
    targeted = collect(
        "content/index.html", "content/services/asset-integrity.html",
        "scripts/templates/dc-drilldown.html", "content/404.html",
    )
    names = ["home", "asset-integrity", "capability-drilldown", "not-found"]
    assert screenshots(targeted) == [
        line for line in shots if any(f" {name} — " in line for name in names)
    ]
