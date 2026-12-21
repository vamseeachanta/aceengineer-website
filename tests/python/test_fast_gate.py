"""Selection contracts: no silent omissions on ambiguous changes."""
from pathlib import Path
from unittest.mock import patch

import pytest
import yaml

from scripts.ci.fast_gate import ROOT, ROUTES, SMOKE, changed_files, command, select


@pytest.mark.parametrize("path", ROUTES)
def test_module_routes_include_smoke_and_dependants(path):
    selected = select([path])
    for kind in SMOKE:
        assert set(SMOKE[kind]) <= set(selected[kind])
        assert set(ROUTES[path].get(kind, [])) <= set(selected[kind])
        assert all((ROOT / test).is_file() for test in selected[kind])


@pytest.mark.parametrize("paths", [None, ["deleted.py"], ["build.js"],
    ["package-lock.json"], ["uv.lock"], ["tests/python/conftest.py"],
    [".github/workflows/ci.yml"], ["scripts/ci/fast_gate.py"],
    ["content/index.html"], ["unknown new file.js"]])
def test_unknown_shared_deleted_inputs_run_full(paths):
    assert select(paths) is None


def test_union_and_direct_test_change():
    selected = select(["scripts/content_sync.py", "scripts/seo/audit.py",
                       "tests/python/test_fast_gate.py", "tests/js/npv-render.test.js"])
    assert "tests/python/test_content_sync.py" in selected["python"]
    assert "tests/python/test_seo_audit.py" in selected["python"]
    assert "tests/python/test_fast_gate.py" in selected["python"]
    assert "tests/js/npv-render.test.js" in selected["jest"]
    assert "tests/js/metadata.test.js" in selected["jest"]


def test_rename_includes_deleted_source(tmp_path):
    (tmp_path / "new.test.js").touch()
    assert select(["old.test.js", "new.test.js"], tmp_path) is None


@pytest.mark.parametrize("event", ["push", "schedule", "workflow_dispatch", "workflow_call"])
def test_non_pr_events_never_filter(event):
    with patch("scripts.ci.fast_gate.subprocess.run") as run:
        assert changed_files(event, "base") is None
        run.assert_not_called()


def test_missing_diff_falls_back():
    assert changed_files("pull_request", "") is None
    with patch("scripts.ci.fast_gate.subprocess.run", side_effect=OSError):
        assert changed_files("pull_request", "base") is None


def test_nul_paths_and_rename_sides():
    with patch("scripts.ci.fast_gate.subprocess.run") as run:
        run.return_value.stdout = b"old name.js\0new name.js\0"
        assert changed_files("pull_request", "base") == ["old name.js", "new name.js"]
        assert "--no-renames" in run.call_args.args[0]


def test_full_commands_and_empty_diff_smoke():
    assert command("python", None, "1/2")[-2:] == ["tests/python", "tests/docs"]
    assert "--passWithNoTests" not in command("jest", None, "1/2")
    selected = select([])
    assert selected == SMOKE
    assert "--runTestsByPath" in command("jest", selected, "2/2")
    assert "--shard=2/2" in command("jest", selected, "2/2")


def test_workflow_preserves_full_nightly_and_lockfile_caches():
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())
    jobs = workflow["jobs"]
    assert "pull_request" in workflow["concurrency"]["cancel-in-progress"]
    for name in ("javascript", "python"):
        steps = jobs[name]["steps"]
        assert any("fast_gate.py" in step.get("run", "") for step in steps)
        for step in steps:
            options = step.get("with", {})
            if options.get("cache") == "npm":
                assert options["cache-dependency-path"] == "package-lock.json"
            if "setup-uv@" in step.get("uses", ""):
                assert options["enable-cache"] is True
                assert options["cache-dependency-glob"] == "uv.lock"
                assert (ROOT / options["cache-dependency-glob"]).is_file()
    nightly = yaml.safe_load((ROOT / ".github/workflows/nightly-rebuild.yml").read_text())
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"
