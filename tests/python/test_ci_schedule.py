"""JavaScript shards build alongside the build job from the same offline inputs."""

from pathlib import Path

import yaml

CI = Path(__file__).resolve().parents[2] / ".github/workflows/ci.yml"


def test_javascript_shards_start_with_the_same_offline_build():
    jobs = yaml.safe_load(CI.read_text(encoding="utf-8"))["jobs"]
    js, build = jobs["javascript"], jobs["build"]
    assert "needs" not in js
    names = [step["name"] for step in js["steps"]]
    steps = {step["name"]: step for step in js["steps"]}
    built = {step["name"]: step for step in build["steps"]}
    # Same history, Node, cache key and build command as the build job.
    for name in ("Check out repository", "Set up Node.js", "Identify offline build", "Build site"):
        assert steps[name] == built[name], name
    assert steps["Check out repository"]["with"]["fetch-depth"] == 0
    assert steps["Build site"]["if"] == "steps.site.outputs.cache-hit != 'true'"
    assert steps["Build site"]["env"] == {"HF_FETCH": "0"}
    restore = steps["Restore offline build"]
    assert restore["id"] == "site"
    assert restore["uses"].startswith("actions/cache/restore@")
    assert restore["with"] == built["Cache offline build"]["with"]
    # Jest needs node_modules on a cache hit too.
    assert steps["Install Node dependencies"] == {"name": "Install Node dependencies", "run": "npm ci"}
    assert names[:6] == [
        "Check out repository", "Set up Node.js", "Identify offline build",
        "Restore offline build", "Install Node dependencies", "Build site",
    ]
    assert not any("download-artifact" in step.get("uses", "") for step in js["steps"])
    # Python and Playwright still use the build job's artifact.
    for name in ("python", "visual"):
        assert jobs[name]["needs"] == "build"
        assert any(
            step.get("with", {}).get("name") == "site" and step["with"]["path"] == "dist"
            for step in jobs[name]["steps"]
        )
