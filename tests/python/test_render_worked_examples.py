"""Exercise the actual CLI in an isolated repository, never the published pages."""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path("scripts/reusable/render_worked_examples.py")
GOLDEN = Path("tests/js/fixtures/mcp-golden")
PAGES = Path("docs/mcp/tools")
ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = "# `sample`\r\n\r\n> Approved prompt\r\n\r\n<!-- worked-example -->\r\n\r\nExplanation."


@pytest.fixture
def run(tmp_path):
    for directory in (SCRIPT.parent, GOLDEN, PAGES):
        (tmp_path / directory).mkdir(parents=True)
    shutil.copy(ROOT / SCRIPT, tmp_path / SCRIPT)

    def invoke(*args, code=0):
        result = subprocess.run(
            [sys.executable, SCRIPT, *args], cwd=tmp_path, capture_output=True, timeout=10
        )
        assert result.returncode == code, result.stderr.decode()
        return result

    return invoke


@pytest.mark.parametrize("tool", ["tug_rom31_speed_thrust", "mattress_restraint_spacing"])
def test_restore_real_page_without_moving_prose(tmp_path, run, tool):
    fixture = GOLDEN / f"{tool}.json"
    shutil.copy(ROOT / fixture, tmp_path / fixture)
    page = tmp_path / PAGES / f"{tool}.md"
    original = (ROOT / PAGES / page.name).read_bytes()
    stale = re.sub(rb"```json\n.*?\n```", b"```json\n{}\n```", original, flags=re.S)
    page.write_bytes(re.sub(rb"^Warning: .*", b"Warning: stale", stale, flags=re.M))

    before = page.read_bytes()
    assert b"stale" in run(tool, "--check", code=1).stderr
    assert run(tool, "--dry").stdout == original
    assert page.read_bytes() == before
    run(tool)
    assert page.read_bytes() == original
    modified = page.stat().st_mtime_ns
    run(tool, "--check")
    run(tool)
    assert page.stat().st_mtime_ns == modified


def test_new_template_first_success_and_warning_changes(tmp_path, run):
    case = {"arguments": {"input": [False, None]}, "outcome": {"result": {"ok": True}, "warnings": []}}
    cases = [{"refused": "outside range"}, case, {"arguments": {}, "outcome": {"result": {}, "warnings": []}}]
    fixture = tmp_path / GOLDEN / "sample.json"
    fixture.write_text(json.dumps({"tool": "sample", "cases": cases}))
    page = tmp_path / PAGES / "sample.md"
    template = tmp_path / "source.md"
    template.write_bytes(TEMPLATE.encode())
    args = ("sample", "--template", template)
    run(*args, "--check", code=1)
    preview = run(*args, "--dry").stdout
    assert not page.exists()
    run(*args)
    run(*args, "--check")
    assert preview == page.read_bytes()
    assert b"Warning:" not in preview
    assert b"\n" not in preview.replace(b"\r\n", b"")
    assert preview.startswith(b"# `sample`\r\n\r\n> Approved prompt\r\n\r\nArguments:")
    assert preview.endswith(b"```\r\n\r\nExplanation.")
    blocks = re.findall(r"```json\n(.*?)\n```", page.read_text(), re.S)
    assert list(map(json.loads, blocks)) == [case["arguments"], case["outcome"]["result"]]

    case["outcome"]["warnings"] = ["first", "second"]
    fixture.write_text(json.dumps({"tool": "sample", "cases": cases}))
    run("sample")
    assert "Warning: first\n\nWarning: second\n\nExplanation." in page.read_text()
    case["outcome"]["warnings"] = []
    fixture.write_text(json.dumps({"tool": "sample", "cases": cases}))
    run("sample")
    assert page.read_bytes() == preview
    template.write_bytes(TEMPLATE.replace("Explanation.", "Replacement.").encode())
    assert b"overwrite" in run(*args, code=2).stderr
    assert page.read_bytes() == preview


@pytest.mark.parametrize(("data", "message"), [
    ('{"tool":"other"}', b"expected fixture"),
    ('{"tool":"sample","cases":[{"refused":"outside range"}]}', b"no successful"),
    ('{"tool":"sample","cases":[{"arguments":{},"outcome":{}}]}', b"result"),
    ('{"tool":"sample","cases":[{"arguments":{},"outcome":{"result":{},"warnings":["a\\nb"]}}]}', b"warnings"),
    ('{"tool":"sample","cases":[],"cases":[]}', b"duplicate"),
    ('{"tool":"sample","cases":[NaN]}', b"without loss"),
    ('{"tool":"sample","cases":[0.1234567890123456789]}', b"without loss"),
])
def test_invalid_reference_is_never_written(tmp_path, run, data, message):
    (tmp_path / GOLDEN / "sample.json").write_text(data)
    page = tmp_path / PAGES / "sample.md"
    page.write_bytes(TEMPLATE.encode())
    assert message in run("sample", code=2).stderr
    assert page.read_bytes() == TEMPLATE.encode()


def test_missing_unsafe_and_ambiguous_inputs(tmp_path, run):
    assert b"invalid tool" in run("../sample", code=2).stderr
    assert b"sample.json" in run("sample", code=2).stderr
    case = {"arguments": {}, "outcome": {"result": {}, "warnings": []}}
    (tmp_path / GOLDEN / "sample.json").write_text(json.dumps({"tool": "sample", "cases": [case]}))
    assert b"sample.md" in run("sample", code=2).stderr
    page = tmp_path / PAGES / "sample.md"
    page.write_bytes((TEMPLATE + "\r\n<!-- worked-example -->").encode())
    assert b"standalone" in run("sample", code=2).stderr
    link = tmp_path / "link.md"
    link.symlink_to(page)
    assert b"symlink" in run("sample", "--template", link, code=2).stderr
    second_link = tmp_path / "another.md"
    second_link.hardlink_to(page)
    assert b"hard-linked" in run("sample", code=2).stderr


def test_unrelated_and_ambiguous_prose_is_protected(tmp_path, run):
    case = {"arguments": {}, "outcome": {"result": {}, "warnings": ["one", "two"]}}
    (tmp_path / GOLDEN / "sample.json").write_text(json.dumps({"tool": "sample", "cases": [case]}))
    page = tmp_path / PAGES / "sample.md"
    page.write_bytes(TEMPLATE.encode())
    run("sample")
    original = page.read_text()
    for before, after in [
        ("# `sample`", "# `another`"),
        ("> Approved prompt", ""),
        ("Warning: two", "Authored prose.\n\nWarning: two"),
        ("Result:", "Missing:"),
    ]:
        edited = original.replace(before, after)
        page.write_text(edited)
        run("sample", code=2)
        assert page.read_text() == edited


def failing_writes():
    # A real write failure: a zero file-size limit makes the first write fail
    # with EFBIG, like a full disk, while every read still works.
    import resource
    import signal

    signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, resource.RLIM_INFINITY))


def test_failed_write_keeps_every_original_byte(tmp_path, run):
    case = {"arguments": {"a": 1}, "outcome": {"result": {"b": 2}, "warnings": []}}
    (tmp_path / GOLDEN / "sample.json").write_text(json.dumps({"tool": "sample", "cases": [case]}))
    page = tmp_path / PAGES / "sample.md"
    page.write_bytes(TEMPLATE.encode())
    page.chmod(0o640)
    run("sample")
    case["outcome"]["result"] = {"b": 3}
    (tmp_path / GOLDEN / "sample.json").write_text(json.dumps({"tool": "sample", "cases": [case]}))
    original = page.read_bytes()

    result = subprocess.run(
        [sys.executable, SCRIPT, "sample"], cwd=tmp_path, capture_output=True, timeout=10,
        preexec_fn=failing_writes, env={"PYTHONDONTWRITEBYTECODE": "1"},
    )
    assert result.returncode == 2, result.stderr.decode()
    assert page.read_bytes() == original
    assert sorted(p.name for p in page.parent.iterdir()) == ["sample.md"]

    run("sample")
    assert b'"b": 3' in page.read_bytes()
    assert page.stat().st_mode & 0o777 == 0o640
    assert sorted(p.name for p in page.parent.iterdir()) == ["sample.md"]
