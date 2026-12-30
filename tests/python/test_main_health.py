"""Exercise the health command offline, including an unrelated green run."""

import json
import os
import runpy
import tempfile
import subprocess
import sys
from pathlib import Path
from unittest.mock import ANY, Mock

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts/ci/main_health.py"


@pytest.mark.parametrize("args", [[], ["--dry-run"]])
def test_main_health(tmp_path, monkeypatch, capsys, args):
    gh = tmp_path / "gh.py"
    gh.write_text(
        """
import datetime, json, os, sys
case = os.environ["CASE"]
endpoint = sys.argv[2]
head = "a" * 40
def run(name, sha=head, result="success"):
    return dict(path=".github/workflows/" + name, id=1, event="push",
                head_sha=sha, status="completed", conclusion=result)
if case == "error":
    sys.exit(1)
if endpoint.endswith("commits/main"):
    print("b"*40 if case == "moving" and os.path.exists("seen") else head)
    if case == "moving": open("seen","w").close()
elif "event=push" in endpoint and "head_sha="+head in endpoint:
    names = "ci.yml".split()
    runs = [run(name) for name in names]
    if case == "missing":
        runs[0]["head_sha"] = "b" * 40
    elif case == "pending":
        runs[0].update(status="queued", conclusion=None)
    else:
        runs[0]["conclusion"] = "success" if case in ("moving","night") else case
    print(json.dumps(dict(workflow_runs=runs)))
elif "event=schedule" in endpoint:
    night = run("nightly-rebuild.yml")
    if case == "night": night["conclusion"] = "failure"
    night.update(event="schedule", created_at=datetime.datetime.now(datetime.UTC).isoformat())
    print(json.dumps(dict(workflow_runs=[night])))
elif "jobs?" in endpoint:
    print(2)
elif endpoint.endswith("jobs/2/logs"):
    print("FAILED tests/test_value.py::test_case[2] - details")
    print("FAIL tests/js/sample.test.js")
else:
    sys.exit(1)
"""
    )
    # Launch the fake CLI through Python on every platform.
    run = subprocess.run

    def run_gh(command, **kwargs):
        assert command[:2] == ["gh", "api"]
        return run([sys.executable, str(gh), *command[1:]], **kwargs)

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(subprocess, "run", run_gh)
    monkeypatch.setattr(sys, "argv", [str(SCRIPT), *args])
    main = runpy.run_path(str(SCRIPT))["main"]
    for case in (
        "success",
        "failure",
        "missing",
        "cancelled",
        "pending",
        "moving",
        "night",
        "error",
    ):
        monkeypatch.setenv("CASE", case)
        assert main() == int(case != "success")
        data = json.loads(capsys.readouterr().out)
        assert data["healthy"] == (case == "success")
        if case != "error":
            assert data["commit"] == "a" * 40
        if case == "failure":
            assert data["failing_tests"] == [
                "tests/js/sample.test.js",
                "tests/test_value.py::test_case[2]",
            ]


@pytest.mark.parametrize("args", [[], ["--dry-run"]])
def test_windows_busy_lock(tmp_path, monkeypatch, capsys, args):
    locked = []

    def busy(fd, mode, size):
        locked.append(os.fstat(fd))
        raise OSError("busy")

    crt = Mock()
    crt.locking.side_effect = busy
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setitem(sys.modules, "fcntl", None)
    monkeypatch.setitem(sys.modules, "msvcrt", crt)
    monkeypatch.setattr(sys, "argv", [str(SCRIPT), *args])
    monkeypatch.setattr(subprocess, "run", Mock(side_effect=AssertionError))
    main = runpy.run_path(str(SCRIPT))["main"]
    assert main() == 1
    crt.locking.assert_called_once_with(ANY, crt.LK_NBLCK, 1)
    # A Windows lock on the script itself breaks a second interpreter loading it.
    assert not os.path.samestat(locked[0], SCRIPT.stat())
    assert os.path.samestat(locked[0], (tmp_path / "aceengineer-main-health.lock").stat())
    assert json.loads(capsys.readouterr().out)["healthy"] is False


@pytest.mark.parametrize("args", [[], ["--dry-run"]])
def test_second_process_reports_busy_lock(tmp_path, monkeypatch, args):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    module = runpy.run_path(str(SCRIPT))
    empty = tmp_path / "no-gh"
    empty.mkdir()
    env = {**os.environ, "PATH": str(empty), "TMPDIR": str(tmp_path)}
    env.update(TEMP=str(tmp_path), TMP=str(tmp_path))
    with open(module["lock_path"](), "ab") as held:
        module["lock_check"](held)
        result = subprocess.run(
            [sys.executable, str(SCRIPT), *args],
            env=env,
            cwd=tmp_path,
            capture_output=True,
            text=True,
            timeout=30,
        )
    assert result.returncode == 1, result.stderr
    data = json.loads(result.stdout)
    assert data["healthy"] is False
    # The lock refused the run before any gh call, which would raise FileNotFoundError.
    [problem] = data["problems"]
    assert problem in {
        f"verification error ({name})"
        for name in ("BlockingIOError", "PermissionError", "OSError")
    }
