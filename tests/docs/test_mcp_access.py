"""Keep the public setup instructions separate from any outreach schedule."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_public_access_does_not_require_an_invitation():
    exposure = (ROOT / "docs/mcp/EXPOSURE.md").read_text(encoding="utf-8")
    assert "without an invitation" in exposure.lower()
    assert re.search(r"invitations? [^.]*on hold until [^.]*use", exposure, re.I)


def test_mcp_access_instructions_do_not_offer_a_plan():
    for filename in (
        "docs/mcp/INSTALL.md",
        "docs/mcp/EXPOSURE.md",
        "docs/mcp/LOCAL.md",
        "content/mcp/index.html",
    ):
        text = (ROOT / filename).read_text(encoding="utf-8")
        for line in text.splitlines():
            if re.search(r"\binvit\w+", line, re.I):
                assert not re.search(r"\bJan(?:uary)?\b", line, re.I), line
        assert not re.search(r"\binvited users\b|\bpaid tier\b", text, re.I), filename
        assert not re.search(
            r"(?:\$|\bUSD\s*)\d|\bfree (?:until|for|months?)\b|\bmonths? free\b"
            r"|\bfree version for \w+ months?\b",
            text,
            re.I,
        ), filename


def test_exposure_and_local_docs_match_main_decisions():
    """Owner rows and product name follow main (#503, #508) after the merge."""
    exposure = (ROOT / "docs/mcp/EXPOSURE.md").read_text(encoding="utf-8")
    local = (ROOT / "docs/mcp/LOCAL.md").read_text(encoding="utf-8")
    for stale in (
        "Legal review recommended",
        "An address that will be answered",
        "DNS TXT record",
        "choose the licence for the repository",
        "Publish the terms and privacy notice",
    ):
        assert stale not in exposure, stale
    assert "use GitHub authentication with `mcp-publisher`" in exposure
    assert "Confirm delivery to `support@aceengineer.com`" in exposure
    for text in (exposure, local):
        assert "AceEngineer MCP" not in text
    assert exposure.splitlines()[2].startswith("Deckhand is a public")
    assert "runs the public Deckhand tools" in local
