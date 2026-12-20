"""INSTALL.md examples match the packages and leave the tool count to tools/list."""

import json
import re
import subprocess
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
INSTALL = ROOT / "docs" / "mcp" / "INSTALL.md"
PLUGIN = ROOT / "plugins" / "aceengineer"
PARSERS = {"json": json.loads, "toml": tomllib.loads}
UNITS = (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen "
    "fourteen fifteen sixteen seventeen eighteen nineteen"
).split()
TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50}
NUMBER_WORDS = {word: n for n, word in enumerate(UNITS)} | TENS
NUMBER_WORDS |= {f"{ten}-{UNITS[i]}": n + i for ten, n in TENS.items() for i in range(1, 10)}


def blocks(text):
    """Return (language, body) for each fenced json and toml block."""
    fences = re.findall(r"^```(\w+)[^\n]*\n(.*?)^```[ \t]*$", text, re.M | re.S)
    return [(lang, body) for lang, body in fences if lang in PARSERS]


def server_urls(config):
    """Return the URL of each server in a client configuration."""
    servers = config.get("mcpServers") or config.get("mcp_servers") or {}
    return [entry.get("url") or entry.get("httpUrl") or entry.get("serverUrl") for entry in servers.values()]


def live_url():
    plugin = server_urls(json.loads((PLUGIN / ".mcp.json").read_text(encoding="utf-8")))
    codex = server_urls(tomllib.loads((PLUGIN / "codex-config.toml").read_text(encoding="utf-8")))
    assert plugin == codex and len(plugin) == 1
    return plugin[0]


def snippet_problems(text, url):
    problems = []
    for number, (lang, body) in enumerate(blocks(text), 1):
        try:
            config = PARSERS[lang](body)
        except ValueError as error:  # both decode errors derive from ValueError
            problems.append(f"{lang} block {number} does not parse: {error}")
            continue
        if "plugins" in config:
            # The local OpenAI marketplace points to a folder. Its mcp.json supplies the URL.
            entries = [(item.get("name"), item.get("source")) for item in config["plugins"]]
            if entries != [("aceengineer", {"source": "local", "path": "./plugins/aceengineer"})]:
                problems.append(f"{lang} block {number} has the wrong marketplace source")
            config = json.loads((PLUGIN / "mcp.json").read_text(encoding="utf-8"))
        found = server_urls(config)
        if not found or any(item != url for item in found):
            problems.append(f"{lang} block {number} names {found}, not {url}")
    # The shell commands and the text carry the address too.
    for address in re.findall(r"https?://[^\s`'\"<>)]*/api/mcp[^\s`'\"<>)]*", text):
        if address != url and not address.startswith("http://127.0.0.1:"):
            problems.append(f"text names {address}, not {url}")
    return problems


def stated_tool_counts(text):
    pattern = r"\b([A-Za-z]+(?:-[A-Za-z]+)?|\d+) (?:read-only )?(?:MCP )?tools\b"
    words = [word.lower() for word in re.findall(pattern, text)]
    return [int(w) if w.isdigit() else NUMBER_WORDS[w] for w in words if w.isdigit() or w in NUMBER_WORDS]


@pytest.fixture(scope="module")
def install():
    return INSTALL.read_text(encoding="utf-8")


def test_snippets_parse_and_name_the_live_url(install):
    assert {lang for lang, _ in blocks(install)} == {"json", "toml"}
    assert snippet_problems(install, live_url()) == []


def test_antigravity_snippet_matches_the_native_plugin(install):
    native = json.loads((PLUGIN / "mcp_config.json").read_text(encoding="utf-8"))
    assert native in [json.loads(body) for lang, body in blocks(install) if lang == "json"]
    assert f"agy mcp add --type http aceengineer {live_url()}" in install
    assert "~/.gemini/config/mcp_config.json" in install
    assert ".agents/mcp_config.json" in install


def test_no_hand_kept_tool_count(install):
    # The count and the tool list are generated from the tool modules
    # (mcp-server/catalog.js), so a new tool edits no shared file. INSTALL.md
    # points at tools/list and the /mcp page instead of stating a number.
    listed = subprocess.run(
        ["node", str(ROOT / "tests" / "python" / "mcp_tool_names.js")],
        check=True, capture_output=True, text=True,
    )
    assert json.loads(listed.stdout), "the server lists no tools"
    assert stated_tool_counts(install) == [], "INSTALL.md states a tool count by hand"
    assert "tools/list" in install


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("./plugins/aceengineer", "./wrong", "json block 1 has the wrong marketplace source"),
        ('"type": "http",', '"type": "http"', "json block 2 does not parse"),
        ('url = "https', "url = https", "toml block 3 does not parse"),
        ('"httpUrl": "https://www.', '"httpUrl": "https://', "json block 5 names"),
        ('"serverUrl": "https://www.', '"serverUrl": "https://', "json block 4 names"),
        ("--type http aceengineer https://www.", "--type http aceengineer https://", "text names https://aceengineer.com/api/mcp"),
        ("--url https://www.", "--url https://", "text names https://aceengineer.com/api/mcp"),
    ],
)
def test_a_planted_fault_is_reported(install, old, new, message):
    assert old in install
    found = snippet_problems(install.replace(old, new, 1), live_url())
    assert any(item.startswith(message) for item in found), found


def test_tool_counts_are_read_from_words_and_digits():
    assert stated_tool_counts("Fourteen read-only tools, 15 tools, twenty-one tools, the tools") == [14, 15, 21]
