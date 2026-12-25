"""Relative links in the repository's Markdown docs resolve (doc_audit, issue #534).

Covers the root Markdown files and everything under ``docs/``. External URLs,
in-page anchors and site routes (``/path``) are out of scope.
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_LINK = re.compile(r"!?\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\)")
_FENCE = re.compile(r"^(```|~~~).*?^\1", re.M | re.S)


def _docs() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "*.md", "docs/**/*.md"], cwd=ROOT, check=True, text=True, capture_output=True
    ).stdout.split()
    return [ROOT / p for p in out if "/" not in p or p.startswith("docs/")]


def _broken(path: Path) -> list[str]:
    text = _FENCE.sub("", path.read_text(encoding="utf-8", errors="ignore"))
    text = re.sub(r"`[^`\n]*`", "", text)
    bad = []
    for target in _LINK.findall(text):
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith(("#", "/")):
            continue
        rel = target.split("#", 1)[0].split("?", 1)[0]
        if rel and not (path.parent / rel).exists():
            bad.append(target)
    return bad


def test_relative_doc_links_resolve() -> None:
    broken = {str(p.relative_to(ROOT)): b for p in _docs() if (b := _broken(p))}
    assert broken == {}
