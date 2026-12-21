"""Small hand-counted fixtures for the CI split and its failure cases."""

import json
import sys
from unittest.mock import patch

import pytest
import yaml

from scripts.ci import jest_shards


def test_new_tests_run_on_prs(monkeypatch):
    monkeypatch.setattr(jest_shards, "SLOW", ("slow.test.js",))
    full = ["new.test.js", "slow.test.js", "smoke.test.js"]
    assert jest_shards.shard_args("fast", full) == [
        "--runTestsByPath",
        "new.test.js",
        "smoke.test.js",
    ]
    assert jest_shards.shard_args("slow", full) == ["--runTestsByPath", "slow.test.js"]
    jest_shards.verify(full, ["smoke.test.js", "new.test.js"], ["slow.test.js"])


@pytest.mark.parametrize(
    ("fast", "slow", "message"),
    [
        (["a"], ["b"], "missing=.*c"),
        (["a", "b"], ["b", "c"], "duplicates=.*b"),
        (["a", "a", "b"], ["c"], "duplicates=.*a"),
        (["a", "b"], ["c", "d"], "unexpected=.*d"),
        ([], ["a", "b", "c"], "fast=0"),
        (["a", "b", "c"], [], "slow=0"),
    ],
)
def test_reject_invalid_partition(fast, slow, message):
    with pytest.raises(SystemExit, match=message):
        jest_shards.verify(["a", "b", "c"], fast, slow)


@pytest.mark.parametrize("slow", [("b", "b"), ("absent",)])
def test_reject_invalid_slow_paths(monkeypatch, slow):
    monkeypatch.setattr(jest_shards, "SLOW", slow)
    with pytest.raises(SystemExit, match="slow Jest paths"):
        jest_shards.shard_args("slow", ["a", "b"])


def test_ci_cannot_skip_an_unknown_prerequisite(tmp_path, monkeypatch):
    monkeypatch.setattr(jest_shards, "ROOT", tmp_path)
    (tmp_path / "package.json").write_text(json.dumps({"jest": {"globalSetup": "other.js"}}))
    with pytest.raises(SystemExit, match="prerequisite"):
        jest_shards.ci_config()


def test_full_run_has_no_selection_and_propagates_failure(monkeypatch):
    monkeypatch.setattr(sys, "argv", ["jest_shards.py", "full"])
    with patch.object(jest_shards.subprocess, "call", return_value=1) as run:
        with pytest.raises(SystemExit) as result:
            jest_shards.main()
    assert result.value.code == 1
    run.assert_called_once_with(jest_shards.JEST + jest_shards.ci_config(), cwd=jest_shards.ROOT)


def test_only_pull_requests_use_fast_shard():
    workflows = jest_shards.ROOT / ".github/workflows"
    ci = yaml.load((workflows / "ci.yml").read_text(), Loader=yaml.BaseLoader)
    nightly = yaml.load((workflows / "nightly-rebuild.yml").read_text(), Loader=yaml.BaseLoader)
    assert "main" in ci["on"]["push"]["branches"]
    assert {"pull_request", "workflow_call"} <= ci["on"].keys()
    assert nightly["on"]["schedule"]
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"
    steps = ci["jobs"]["javascript"]["steps"]
    [jest] = [step for step in steps if "jest_shards.py" in step.get("run", "")]
    assert jest["env"]["JEST_SUITE"] == (
        "${{ github.event_name == 'pull_request' && 'fast' || 'full' }}"
    )
    assert jest["run"].endswith('jest_shards.py "$JEST_SUITE"')
    assert any(
        step.get("run", "").endswith("jest_shards.py check")
        for step in ci["jobs"]["python"]["steps"]
    )
