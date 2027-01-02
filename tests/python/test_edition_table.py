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


def catalogue_with(tmp_path, **changes):
    """A copy of the real catalogue with some edition bases replaced."""
    data = json.loads((ROOT / "mcp-server/catalogue.json").read_text())
    for tool in data["tools"]:
        tool["edition_basis"] = changes.get(tool["name"], tool["edition_basis"])
    path = tmp_path / "catalogue.json"
    path.write_text(json.dumps(data))
    return path, data


def published_rows(document):
    lines = document.splitlines()
    start, end, _ = edition.locate_table(lines)
    return lines[start + 2:end]


def test_removing_an_existing_row_needs_review(tmp_path):
    original = EXAMPLES.read_text()
    old_basis = edition.locate_table(original.splitlines(True))[2]["towline_load"]
    doc = tmp_path / "EXAMPLES.md"
    doc.write_text(original)
    catalogue, _ = catalogue_with(tmp_path, towline_load=None)
    reviewed = yaml.safe_load(LABELS.read_text())
    labels = tmp_path / "labels.json"

    # Dropping the label alone must not delete the published row (37 -> 36).
    del reviewed["towline_load"]
    labels.write_text(json.dumps(reviewed))
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode != 0 and "towline_load" in result.stderr
    assert doc.read_text() == original

    # Wrong, malformed or non-text confirmations are refused. JSON NaN parses as a float.
    for bad in ["Other basis", old_basis + " ", "", None, True, 0, [old_basis], {"x": 1}]:
        reviewed["towline_load"] = {"remove": bad}
        labels.write_text(json.dumps(reviewed))
        result = run(doc, labels, "--catalogue", catalogue)
        assert result.returncode != 0 and "towline_load" in result.stderr, bad
        assert doc.read_text() == original
    labels.write_text(json.dumps(reviewed).replace('{"remove": {"x": 1}}', '{"remove": NaN}'))
    assert "NaN" in labels.read_text()
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode != 0 and doc.read_text() == original

    # A removal cannot override a basis the catalogue still records.
    reviewed["towline_load"] = {"remove": old_basis}
    labels.write_text(json.dumps(reviewed))
    result = run(doc, labels)
    assert result.returncode != 0 and "towline_load" in result.stderr
    assert doc.read_text() == original

    # The reviewed removal deletes exactly that row; repeating it changes nothing.
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode == 0, result.stderr
    after = doc.read_text()
    assert len(published_rows(original)) == 37 and len(published_rows(after)) == 36
    assert [r for r in published_rows(original) if "`towline_load`" not in r] == published_rows(after)
    assert run(doc, labels, "--catalogue", catalogue).returncode == 0
    assert doc.read_text() == after


def test_all_null_catalogue_cannot_empty_the_table(tmp_path):
    doc = tmp_path / "EXAMPLES.md"
    doc.write_bytes(EXAMPLES.read_bytes())
    _, data = catalogue_with(tmp_path)
    catalogue, _ = catalogue_with(tmp_path, **{tool["name"]: None for tool in data["tools"]})
    labels = tmp_path / "labels.yaml"
    labels.write_text("{}")
    result = run(doc, labels, "--catalogue", catalogue)
    assert result.returncode != 0 and "towline_load" in result.stderr
    assert doc.read_bytes() == EXAMPLES.read_bytes()


@pytest.mark.parametrize("spaces", ["", "  ", " \t"])
@pytest.mark.parametrize("orphan", [
    "| `towline_load` | Old label | Old basis |", "`towline_load` | Old label | Old basis |",
    "`towline_load` | Old label | Old basis",
    # Empty or blank cells, missing backticks and no spaces (second reader, round 2).
    "`towline_load`||Old basis", "`towline_load`| |Old basis|", "towline_load|Old basis",
    "` towline_load ` |  | Old basis", "`towline_load`|",
    # Escaped punctuation and multi-backtick code spans (second reader, round 3).
    r"towline\_load | Label | Old basis", "``towline_load`` | Label | Old basis",
    "*towline_load* | Label | Old basis", "<code>towline_load</code> | Label | Old basis",
    r"towline_load \| Label \| Old basis", "towline_load &#124; Label &vert; Old basis",
])
def test_orphaned_row_after_blank_line_is_refused(tmp_path, spaces, orphan):
    original = EXAMPLES.read_text()
    row, = [line for line in original.splitlines(True) if line.startswith("| `towline_load` | Noble")]
    orphan += spaces
    broken = original.replace(row, f"\n{orphan}\n").encode()
    doc = tmp_path / "EXAMPLES.md"
    doc.write_bytes(broken)
    result = run(doc, LABELS)
    assert result.returncode != 0 and "blank line" in result.stderr
    assert doc.read_bytes() == broken


def unusual_values():
    np = pytest.importorskip("numpy")
    import datetime
    return [
        None, float("nan"), True, np.bool_(True), np.float64("nan"), np.int64(1),
        np.timedelta64(1, "D"), np.datetime64("2026-12-27"), datetime.timedelta(1),
        datetime.date(2026, 12, 27), datetime.datetime(2026, 12, 27), 1 + 2j,
        np.ma.masked, np.ma.array(["A"], mask=[True])[0], b"Recorded", "Rec\norded", " Recorded",
    ]


def test_unusual_values_are_refused_everywhere():
    document = EMPTY.replace("\n\nCaption", "\n| `tool` | Old | Recorded |\n\nCaption")
    for value in unusual_values():
        if value is not None:  # JSON null is the catalogue's "cites no standard".
            with pytest.raises(ValueError):
                edition.catalogue_bases({"tools": [{"name": "tool", "edition_basis": value}]})
        with pytest.raises(ValueError):
            edition.render(document, {"tool": "Recorded"}, {"tool": value})
        with pytest.raises(ValueError):
            edition.render(document, {"tool": "Recorded"}, {"tool": {"label": value, "edition_basis": "Recorded"}})
        with pytest.raises(ValueError):
            edition.render(document, {}, {"tool": {"remove": value}})
    assert edition.catalogue_bases({"tools": [{"name": "tool", "edition_basis": None}]}) == {}
