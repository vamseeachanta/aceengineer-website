"""Keep the PR jobs independent of Playwright and preserve full visual runs."""

from pathlib import Path

import yaml

WORKFLOWS = Path(__file__).resolve().parents[2] / ".github/workflows"


def workflow(name):
    # Keep the GitHub Actions key "on" as a string.
    return yaml.load((WORKFLOWS / name).read_text(), Loader=yaml.BaseLoader)


def test_playwright_runs_on_main_nightly_and_manual_runs_only():
    ci = workflow("ci.yml")
    nightly = workflow("nightly-rebuild.yml")
    assert {"pull_request", "workflow_dispatch", "workflow_call"} <= ci["on"].keys()
    assert "main" in ci["on"]["push"]["branches"]
    assert nightly["on"]["schedule"]
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"

    jobs = ci["jobs"]
    for name in ("build", "javascript", "python", "mcp-parity"):
        assert "if" not in jobs[name]
    visual = jobs["visual"]
    assert visual["if"] == "github.event_name != 'pull_request'"
    assert visual["continue-on-error"] == "true"
    assert any(
        step.get("run") == "npm run test:visual" and "if" not in step
        for step in visual["steps"]
    )
    assert any(
        step.get("with", {}).get("name") == "visual-regression-report"
        and step.get("if") == "always()"
        for step in visual["steps"]
    )


def test_javascript_starts_with_the_same_offline_build():
    jobs = workflow("ci.yml")["jobs"]
    js = jobs["javascript"]
    assert "needs" not in js
    steps = js["steps"]
    checkout, setup, install, build = steps[:4]
    assert steps[:4] == jobs["build"]["steps"][:4]
    assert checkout["with"]["fetch-depth"] == "0"
    assert setup["with"]["cache"] == "npm"
    assert install["run"] == "npm ci"
    assert build["env"]["HF_FETCH"] == "0"
    assert build["run"] == "npm run build"
    assert not any("download-artifact" in step.get("uses", "") for step in steps)
    for name in ("python", "visual"):
        assert jobs[name]["needs"] == "build"
        assert any(
            step.get("with", {}).get("name") == "site"
            and step["with"]["path"] == "dist"
            for step in jobs[name]["steps"]
        )
