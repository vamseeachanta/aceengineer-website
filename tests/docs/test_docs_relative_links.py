"""Relative links in the repository's Markdown docs resolve (doc_audit, issue #534).

Covers the root Markdown files and everything under ``docs/``: inline links and
images (bare or ``<...>`` targets; titles in double quotes, single quotes or
parentheses) and reference definitions (``[label]: target``). External URLs,
in-page anchors, site routes (``/path``), footnotes and HTML ``href``/``src`` are
out of scope.
"""

from __future__ import annotations

import re
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from markdown_it import MarkdownIt

from scripts.reusable.article_tools import read, require

ROOT = Path(__file__).resolve().parents[2]
# Keep definitions as blocks, and distinguish reference uses from inline links.
_MARKDOWN = MarkdownIt("commonmark", {"inline_definitions": True, "store_labels": True})


def _docs() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "*.md", "docs/**/*.md"], cwd=ROOT, check=True, text=True, capture_output=True
    ).stdout.split()
    return [ROOT / p for p in out if "/" not in p or p.startswith("docs/")]


def _broken(path: Path) -> list[str]:
    """Return missing relative targets in a UTF-8 Markdown file given by a Path."""
    require(isinstance(path, Path) and path.is_file(), "expected a Path to a Markdown file")
    targets = []
    for block in _MARKDOWN.parse(read(path)):
        if block.type == "definition" and not block.meta["label"].startswith("^"):
            targets.append(block.meta["url"])
        for token in block.children or ():
            # Check each definition once, even if unused or referenced many times.
            if "label" in token.meta:
                continue
            if token.type == "link_open":
                targets.append(token.attrs["href"])
            elif token.type == "image":
                targets.append(token.attrs["src"])

    bad = []
    for target in targets:
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith(("#", "/")):
            continue
        # The parser URL-encodes spaces and non-ASCII characters.
        target = _MARKDOWN.normalizeLinkText(target)
        rel = target.split("#", 1)[0].split("?", 1)[0]
        if rel and not (path.parent / rel).exists():
            bad.append(target)
    return bad


def test_relative_doc_links_resolve() -> None:
    broken = {str(p.relative_to(ROOT)): b for p in _docs() if (b := _broken(p))}
    assert broken == {}


# CommonMark 0.31.2 §§6.3 and 4.7. Check the entire destination, including
# when the prefix before the first parenthesis is itself a valid directory.
@pytest.mark.parametrize(
    "text, expected",
    [
        ('[a](missing.md "t")', "missing.md"),
        ("[a](missing.md 't')", "missing.md"),
        ("[a](missing.md (t))", "missing.md"),
        (r"[a](missing.md 'don\'t')", "missing.md"),
        (r'[a](missing.md "say \"hi\"")', "missing.md"),
        (r"[a](missing.md (a \(note\)))", "missing.md"),
        ("[a](<missing 9.md>)", "missing 9.md"),
        ("[a](<missing 9.md> 't')", "missing 9.md"),
        ("![a](missing.png)", "missing.png"),
        ("[a](guide(v2).md)", "guide(v2).md"),
        ("![a](guide(v(2)).png)", "guide(v(2)).png"),
        ("[a][r]\n\n[r]: guide(v2).md", "guide(v2).md"),
        ("[a][r] ![b][r]\n\n> [r]: guide(v2).md", "guide(v2).md"),
        ("[a][r]\n\n[r]: missing.md", "missing.md"),
        ("[a][r]\n\n[r]: <missing 9.md> 't'", "missing 9.md"),
        ("[r]:\n  missing.md", "missing.md"),
        ("   [r]: missing.md", "missing.md"),
        ("[a][r]\n\n> [r]: missing.md", "missing.md"),
        ("- [r]: missing.md", "missing.md"),
    ],
)
def test_broken_link_forms_are_flagged(tmp_path: Path, text: str, expected: str) -> None:
    (tmp_path / "guide").mkdir()
    doc = tmp_path / "doc.md"
    doc.write_text(text + "\n", encoding="utf-8")
    assert _broken(doc) == [expected]


@pytest.mark.parametrize(
    "text",
    [
        "[a](<my file.md>)",
        "[a](<my file.md> 't')",
        "[a](exists.md (t))",
        "[r]: <my file.md>",
        "[r]: exists.md 'title'",
        "[a][r]\n\n[r]: ok(v2).md",
        "[^1]: a footnote, not a link definition",
        "A note[^1]\n\n[^1]: missing.md",
        "[status]: pending review",
        "Paragraph\n[r]: missing.md",
        "    [r]: missing.md",  # indented 4: a code block, not a definition
        "```\n[r]: missing.md\n```",
        "  ```\n  [r]: missing.md\n  ```",
        "[r]: https://example.com",
        "[r]: #anchor",
        "",
    ],
)
def test_resolving_or_out_of_scope_forms_pass(tmp_path: Path, text: str) -> None:
    (tmp_path / "my file.md").write_text("x", encoding="utf-8")
    (tmp_path / "exists.md").write_text("x", encoding="utf-8")
    (tmp_path / "ok(v2).md").write_text("x", encoding="utf-8")
    doc = tmp_path / "doc.md"
    doc.write_text(text + "\n", encoding="utf-8")
    assert _broken(doc) == []


def test_broken_rejects_invalid_utf8(tmp_path: Path) -> None:
    doc = tmp_path / "doc.md"
    doc.write_bytes(b"[a](missing.\xffmd)")
    with pytest.raises(UnicodeDecodeError):
        _broken(doc)


@pytest.mark.parametrize("value", [True, None, float("nan"), 1j, "doc.md", datetime.min, timedelta()])
def test_broken_rejects_non_paths(value: object) -> None:
    with pytest.raises(ValueError):
        _broken(value)


def test_broken_rejects_numpy_inputs() -> None:
    np = pytest.importorskip("numpy")
    for value in (
        np.bool_(True), np.int64(1), np.timedelta64(1, "D"), np.datetime64("NaT", "D"),
        np.ma.masked, np.ma.masked_all((2, 1)), np.full((2, 1), np.nan),
    ):
        with pytest.raises(ValueError):
            _broken(value)
