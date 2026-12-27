"""Exercise the public CLI on copies of the edition table."""

import json
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

from scripts.reusable import edition_table as edition

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/reusable/edition_table.py"
LABELS = SCRIPT.with_name("editions.yaml")
EXAMPLES = ROOT / "docs/mcp/EXAMPLES.md"
EMPTY = f"Before\n\n{edition.HEADER}\n|---|---|---|\n\nCaption\n"


def run(doc, labels, *args):
    return subprocess.run(
        [sys.executable, SCRIPT, "render", labels, "--examples", doc, *args],
        capture_output=True, text=True, timeout=10,
    )


@pytest.mark.parametrize(("tool", "suffix"), [
    ("pipeline_wall_check", "yaml"),  # Multiple standards in one basis.
    ("weld_preheat", "json"),         # An edition in the label, basis not established.
])
def test_restore_real_row_and_repeat(tmp_path, tool, suffix):
    original = EXAMPLES.read_bytes()
    row, = [line for line in original.splitlines(True) if line.startswith(f"| `{tool}` |".encode())]
    doc = tmp_path / "EXAMPLES.md"
    before = original.replace(row, b"")
    doc.write_bytes(before)
    labels = LABELS
    if suffix == "json":
        labels = tmp_path / "labels.json"
        labels.write_text(json.dumps(yaml.safe_load(LABELS.read_text())))

    preview = run(doc, labels, "--dry")
    assert preview.returncode == 0, preview.stderr
    assert row.decode() in preview.stdout
    assert doc.read_bytes() == before

    first = run(doc, labels)
    assert first.returncode == 0, first.stderr
    assert doc.read_bytes() == original
    stamp = doc.stat().st_mtime_ns
    second = run(doc, labels)
    assert second.returncode == 0, second.stderr
    assert doc.read_bytes() == original
    assert doc.stat().st_mtime_ns == stamp


def test_reviewed_change_cannot_override_catalogue(tmp_path):
    doc = tmp_path / "examples.md"
    old = EMPTY.replace("\n\nCaption", "\n| `check` | Old | Edition A |\n\nCaption")
    doc.write_bytes(old.replace("\n", "\r\n").encode())
    catalogue = tmp_path / "catalogue.json"
    catalogue.write_text(json.dumps({"tools": [
        {"name": "skip", "edition_basis": None},
        {"name": "check", "edition_basis": "Edition B"},
    ]}))
    labels = tmp_path / "labels.json"
    before = doc.read_bytes()
    for value in ["Reviewed", {"label": "Reviewed", "edition_basis": "Waiver"}]:
        labels.write_text(json.dumps({"check": value}))
        result = run(doc, labels, "--catalogue", catalogue)
        assert result.returncode != 0 and "edition_basis" in result.stderr
        assert doc.read_bytes() == before

    labels.write_text(json.dumps({"check": {"label": "Reviewed", "edition_basis": "Edition B"}}))
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode == 0, result.stderr
    assert doc.read_bytes() == before.replace(b"Old | Edition A", b"Reviewed | Edition B")


@pytest.mark.parametrize(("filename", "content", "message"), [
    ("labels.yaml", "{}", "missing reviewed labels"),
    ("labels.yaml", "check: A\ncheck: B", "duplicate key"),
    ("labels.json", '{"check":"A","check":"B"}', "duplicate key"),
    ("labels.json", '{"check":false}', "check label"),
    ("labels.json", '{"check":"  "}', "check label"),
    ("labels.yaml", "check: A | B", "check label"),
    ("labels.yaml", "check: |\n  A\n  B", "check label"),
    ("labels.yaml", "check: A\nother: B", "without a catalogue basis"),
    ("labels.yaml", "check: {label: A, waiver: true}", "edition_basis"),
])
def test_invalid_input_never_writes(tmp_path, filename, content, message):
    catalogue = tmp_path / "catalogue.json"
    catalogue.write_text('{"tools":[{"name":"check","edition_basis":"Recorded"}]}')
    labels = tmp_path / filename
    labels.write_text(content)
    doc = tmp_path / "examples.md"
    doc.write_text(EMPTY)
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode != 0 and message in result.stderr
    assert doc.read_text() == EMPTY


@pytest.mark.parametrize("tools", [
    [], [{"name": "check"}], [{"name": "check", "edition_basis": 0}],
    [{"name": "check", "edition_basis": "A\nB"}],
    [{"name": "check", "edition_basis": None}] * 2,
])
def test_invalid_catalogue(tools):
    with pytest.raises(ValueError):
        edition.catalogue_bases({"tools": tools})


@pytest.mark.parametrize("document", [
    "No table", EMPTY * 2, EMPTY.replace("|---|", "|--|"),
    EMPTY.replace("Caption", "| `tool` | Old | Recorded |"),
    EMPTY.replace("\n\nCaption", "\n| broken row |\n\nCaption"),
])
def test_ambiguous_boundaries(document):
    with pytest.raises(ValueError):
        edition.render(document, {"tool": "Recorded"}, {"tool": "Reviewed"})


def test_missing_labels_file(tmp_path):
    result = run(EXAMPLES, tmp_path / "missing.yaml", "--dry")
    assert result.returncode != 0 and "missing.yaml" in result.stderr
