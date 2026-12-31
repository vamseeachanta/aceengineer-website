"""Check real Playwright discovery and workflow routing without updating baselines."""

import json
import os
import subprocess
from pathlib import Path
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github/workflows"


def collect(tmp_path, *files):
    diff = tmp_path / "paths"
    diff.write_bytes(b"".join(os.fsencode(path) + b"\0" for path in files))
    output = subprocess.check_output(
        ["node", ROOT / "node_modules/@playwright/test/cli.js", "test", "--list", "--reporter=list"],
        cwd=ROOT, encoding="utf-8", timeout=30,
        env={**os.environ, "VISUAL_CHANGED_FILES": str(diff) if files else ""},
    )
    return [line for line in output.splitlines() if ".spec.js:" in line]


def screenshots(lines):
    return [line for line in lines if "pages.spec.js:" in line]


def test_discovery_uses_node_instead_of_the_posix_shim(tmp_path):
    with patch.object(subprocess, "check_output", return_value="") as run:
        collect(tmp_path)
    package = "node_modules/@playwright/test"
    cli = json.loads((ROOT / "package-lock.json").read_text())["packages"][package]["bin"]["playwright"]
    assert run.call_args.args[0][:2] == ["node", ROOT / package / cli]


def test_full_and_shared_coverage(tmp_path):
    full = collect(tmp_path)
    # The committed PNG inventory is independent of the selector.
    assert len(screenshots(full)) == len(list((ROOT / "tests/visual/__screenshots__").glob("*/*.png"))) > 0
    assert any("every built page" in line for line in full)
    for source in ("content/partials/nav.html", "unknown-input"):
        assert screenshots(collect(tmp_path, source)) == screenshots(full)
    docs = collect(tmp_path, "docs/guide.md")
    assert docs == [line for line in full if "pages.spec.js:" not in line and "every built page" not in line]


def test_selected_pages_and_components(tmp_path):
    full = screenshots(collect(tmp_path))
    # Old and new paths, a generated page, and the custom missing-page route.
    targeted = collect(tmp_path, "content/index.html", "content/energy.html",
                       "scripts/templates/dc-drilldown.html", "content/404.html")
    names = ["home", "no-footer-page", "capability-drilldown", "not-found"]
    assert screenshots(targeted) == [
        line for line in full if any(f" {name} — " in line for name in names)
    ]
    # Six service destinations, each with viewport, nav, footer and detail in two viewports.
    services = collect(tmp_path, "content/partials/service-page.html")
    assert len(screenshots(services)) == 6 * 4 * 2
    assert all("received outputs and service detail" in line for line in screenshots(services))
    about = collect(tmp_path, "content/about.html")
    assert not screenshots(about)
    assert sum("affected pages" in line for line in about) == 2


def test_route_selection_and_baseline_edits():
    subprocess.run(["node", "-e", """
        const assert = require('node:assert/strict');
        const { builtRoute, changedFiles, affectsPage, selectShot } = require('./tests/visual/selection');
        const { win32, posix } = require('node:path');
        for (const paths of [win32, posix]) {
            const blog = 'blog/3d-printed-bridge-design-and-testing.html';
            assert(affectsPage('content/' + blog, builtRoute('dist', paths.join('dist', blog), paths)));
            const service = builtRoute('dist', paths.join('dist', 'services', 'asset-integrity.html'), paths);
            assert(affectsPage('content/partials/service-page.html', service));
        }
        process.env.VISUAL_CHANGED_FILES = 'absent-diff';
        assert.equal(changedFiles(), null);
        const partial = 'content/partials/scope-invitation.html';
        assert(affectsPage(partial, '/about.html'));
        assert(affectsPage(partial, '/services/asset-integrity.html'));
        assert(!affectsPage(partial, '/energy.html'));
        assert(affectsPage('config/capabilities.yaml', '/capabilities/field-explorer.html'));
        assert(affectsPage('content/partials/sloshing-capability-nav.html', '/reports/sloshing/validation.html'));
        assert(affectsPage('mcp-server/catalog.js', '/mcp/index.html'));
        assert(affectsPage('assets/data/module-catalogue-summary.json', '/index.html'));
        assert(affectsPage('data/hf-cache/example__dc_bores.json', '/capabilities/dc-drilldown.html'));
        assert(affectsPage('data/hf-cache/example__dc_bores.json', '/capabilities/dc-days-qaqc.html'));
        const paths = ['tests/visual/__screenshots__/mobile/home-nav.png'];
        const page = { id: 'home', path: '/index.html' };
        assert.equal(selectShot(paths, page, 'home'), null);
        const selected = selectShot(paths, page, 'home-nav');
        assert(selected('mobile'));
        assert(!selected('desktop'));
    """], cwd=ROOT, check=True, timeout=10)


def test_workflow_keeps_full_runs_and_pinned_browser():
    jobs = yaml.safe_load((WORKFLOWS / "ci.yml").read_text())["jobs"]
    nightly = yaml.safe_load((WORKFLOWS / "nightly-rebuild.yml").read_text())
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"
    visual = jobs["visual"]
    assert visual["needs"] == "build" and "if" not in visual
    packages = json.loads((ROOT / "package-lock.json").read_text())["packages"]
    version = packages["node_modules/@playwright/test"]["version"]
    assert visual["env"]["PLAYWRIGHT_IMAGE"] == f"mcr.microsoft.com/playwright:v{version}-noble"
    steps = {step["name"]: step for step in visual["steps"]}
    assert steps["Check out repository"]["with"]["fetch-depth"] >= 2
    script = steps["Run visual regression suite"]["run"]
    assert '"$GITHUB_EVENT_NAME" == pull_request' in script
    assert 'git diff --name-only --no-renames -z "$BASE" HEAD' in script
    assert '"$PLAYWRIGHT_IMAGE" npm run test:visual' in script
    assert "PLAYWRIGHT_IMAGE" in steps["Restore Playwright browsers and fonts"]["with"]["key"]
    assert steps["Upload diffs and report"]["if"] == "always()"
    build = {step["name"]: step for step in jobs["build"]["steps"]}
    assert build["Cache offline build"]["with"]["path"] == "dist/"
    assert build["Build site"]["if"] == "steps.site.outputs.cache-hit != 'true'"
