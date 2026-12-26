"""The owner's Objective section (#556) stands word for word near the top of AGENTS.md and README.md."""

from __future__ import annotations

from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]

OBJECTIVE = """\
## Objective

The Deckhand MCP and the site. Every tool returns inputs, method, code spread, warnings and sources; the user's AI writes the report. Life-cycle tool #543, 50-call counter #544.

- Serves: More useful MCP tools; Every tool proven right; Reach
- Measure: Live tools; merged-to-live time; calls per user (from January).
- Ecosystem objective: watch real-world work, help with the Deckhand MCP, reach people, do the work, offer paid support, and improve every cycle.
- Seamless rule: each repository states what it hands to the next layer and one measure. Work that moves neither this repository's measure nor an ecosystem objective's measure waits.
"""


@pytest.mark.parametrize("name", ["AGENTS.md", "README.md"])
def test_objective_section_is_first_and_word_for_word(name: str) -> None:
    text = (REPO_ROOT / name).read_text(encoding="utf-8")
    headings = [line for line in text.splitlines() if line.startswith("## ")]
    assert headings.count("## Objective") == 1
    assert headings[0] == "## Objective"
    assert OBJECTIVE in text
