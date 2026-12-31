"""The nightly caller can use a qualified pool. PR code stays hosted."""

from pathlib import Path

import yaml


def test_nightly_pool_requires_schedule_on_main_and_an_explicit_opt_in():
    workflows = Path(__file__).resolve().parents[2] / ".github/workflows"
    nightly = yaml.safe_load((workflows / "nightly-rebuild.yml").read_text())
    assert nightly["jobs"]["checks"]["uses"] == "./.github/workflows/ci.yml"
    assert nightly["jobs"]["rebuild"]["runs-on"] == "ubuntu-latest"
    ci = yaml.safe_load((workflows / "ci.yml").read_text())
    assert "pull_request" in ci[True] and "workflow_call" in ci[True]
    for name, job in ci["jobs"].items():
        assert " ".join(job["runs-on"].split()) == (
            "${{ github.event_name == 'schedule' && github.ref == 'refs/heads/main' "
            "&& vars.NIGHTLY_RUNNER == 'self-hosted-x64' "
            """&& fromJSON('["self-hosted","Linux","X64"]') || 'ubuntu-latest' }}"""
        ), name
