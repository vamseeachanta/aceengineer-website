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
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import unquote

import pytest
from markdown_it import MarkdownIt

ROOT = Path(__file__).resolve().parents[2]
# Check definitions even when unused. Labels distinguish references from inline links.
_MD = MarkdownIt("commonmark", {"inline_definitions": True, "store_labels": True})


def _docs() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "*.md", "docs/**/*.md"], cwd=ROOT, check=True, text=True, capture_output=True
    ).stdout.split()
    return [ROOT / p for p in out if "/" not in p or p.startswith("docs/")]


def _targets(text: str) -> Iterator[str]:
    for block in _MD.parse(text):
        if block.type == "definition" and not block.meta["label"].startswith("^"):
            yield block.meta["url"]
        for token in block.children or []:
            if "label" in token.meta:
                continue  # Checked at the definition.
            if token.type == "link_open":
                yield token.attrs["href"]
            elif token.type == "image":
                yield token.attrs["src"]


def _broken(path: Path) -> list[str]:
    bad = []
    for target in _targets(path.read_text(encoding="utf-8", errors="ignore")):
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith(("#", "/")):
            continue
        rel = unquote(target.split("#", 1)[0].split("?", 1)[0])
        if rel and not (path.parent / rel).exists():
            bad.append(target)
    return bad


def test_relative_doc_links_resolve() -> None:
    broken = {str(p.relative_to(ROOT)): b for p in _docs() if (b := _broken(p))}
    assert broken == {}


# One case per link form. CommonMark 0.31.2 section 6.3 (Examples 489, 505)
# and section 4.7 / Example 527 (reference definitions); GitHub renders all.
_FORMS = {
    "double-quoted title": '[a](missing.md "t")',
    "single-quoted title": "[a](missing.md 't')",
    "parenthesised title": "[a](missing.md (t))",
    "angle target with spaces": "[a](<missing 9.md>)",
    "angle target with title": "[a](<missing 9.md> 't')",
    "image": "![a](missing.png)",
    "reference definition": "[a][r]\n\n[r]: missing.md",
    "reference definition, angle target": "[a][r]\n\n[r]: <missing 9.md> 't'",
    "reference definition, target on next line": "[r]:\n  missing.md",
    "reference definition, indented 3": "   [r]: missing.md",
}



@pytest.mark.parametrize("text", ["[x](guide(2).md)", "[x][r]\n\n[r]: guide(2).md"])
def test_parentheses_are_part_of_the_destination(tmp_path: Path, text: str) -> None:
    (tmp_path / "guide").mkdir()
    doc = tmp_path / "doc.md"
    doc.write_text(text, encoding="utf-8")
    assert _broken(doc) == ["guide(2).md"]
    (tmp_path / "guide(2).md").touch()
    assert _broken(doc) == []


@pytest.mark.parametrize("title", [r"'engineer\'s guide'", r'"a \"guide\""', r"(a \(guide\))"])
def test_escaped_title_delimiters(tmp_path: Path, title: str) -> None:
    doc = tmp_path / "doc.md"
    doc.write_text(f"[a](missing.md {title})", encoding="utf-8")
    assert _broken(doc) == ["missing.md"]


@pytest.mark.parametrize("marker", ["> ", "- ", "1. "])
def test_definitions_inside_containers(tmp_path: Path, marker: str) -> None:
    doc = tmp_path / "doc.md"
    doc.write_text(f"[x][r]\n\n{marker}[r]: missing.md", encoding="utf-8")
    assert _broken(doc) == ["missing.md"]


@pytest.mark.parametrize("form", sorted(_FORMS))
def test_broken_link_forms_are_flagged(tmp_path: Path, form: str) -> None:
    doc = tmp_path / "doc.md"
    doc.write_text(_FORMS[form] + "\n", encoding="utf-8")
    assert _broken(doc) != [], form


@pytest.mark.parametrize(
    "text",
    [
        "[a](<my file.md>)",
        "[a](<my file.md> 't')",
        "[a](exists.md (t))",
        "[r]: <my file.md>",
        "[r]: exists.md 'title'",
        "[^1]: a footnote, not a link definition",
        "    [r]: missing.md",  # indented 4: a code block, not a definition
        "```\n[r]: missing.md\n```",
        "[r]: https://example.com",
        "[r]: #anchor",
        "",
    ],
)
def test_resolving_or_out_of_scope_forms_pass(tmp_path: Path, text: str) -> None:
    (tmp_path / "my file.md").write_text("x", encoding="utf-8")
    (tmp_path / "exists.md").write_text("x", encoding="utf-8")
    doc = tmp_path / "doc.md"
    doc.write_text(text + "\n", encoding="utf-8")
    assert _broken(doc) == []
