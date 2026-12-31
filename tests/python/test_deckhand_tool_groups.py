"""The tool-group chart of the MCP guide: every live tool in one group, the groups add up to the total."""

import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / "assets" / "data" / "deckhand-tool-groups.json").read_text())
CATALOGUE = json.loads((ROOT / "mcp-server" / "catalogue.json").read_text())
ARTICLE = (ROOT / "content" / "blog" / "aceengineer-mcp-server-engineering-calculations.html").read_text()

spec = importlib.util.spec_from_file_location("tool_groups_chart", ROOT / "scripts" / "mcp" / "tool_groups_chart.py")
chart = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chart)

COUNT = DATA["count"]


def test_groups_add_up_to_the_total():
    assert sum(g["count"] for g in COUNT["groups"]) == COUNT["total"]
    for g in COUNT["groups"]:
        assert g["count"] == len(g["tools"]), g["group"]


def test_every_tool_is_in_exactly_one_group():
    tools = [t for g in COUNT["groups"] for t in g["tools"]]
    assert len(tools) == len(set(tools)) == COUNT["total"]


def test_groups_are_sorted_by_size():
    counts = [g["count"] for g in COUNT["groups"]]
    assert counts == sorted(counts, reverse=True)


def test_the_count_follows_the_grouping_maps():
    domains = {t["name"]: t["domain"] for t in CATALOGUE["tools"]}
    for g in COUNT["groups"]:
        for tool in g["tools"]:
            assert chart.group_of(tool, DATA, domains) == g["group"], tool


def test_every_catalogue_tool_has_a_group():
    # A tool added to the release can be counted by a rerun, without editing the data file.
    domains = {t["name"]: t["domain"] for t in CATALOGUE["tools"]}
    for name in domains:
        assert chart.group_of(name, DATA, domains)


def test_the_article_shows_the_count_of_the_data_file():
    start, end = ARTICLE.index(chart.START) + len(chart.START), ARTICLE.index(chart.END)
    assert ARTICLE[start:end].strip() == chart.render(COUNT)
    total = f"{COUNT['total']} tools on {chart.long_date(COUNT['date'])}"
    assert f'<span class="tool-total">{total}</span>' in ARTICLE


def test_the_plan_counts_match_the_data_file():
    planned = DATA["planned"]["groups"]
    issues = [i for g in planned for i in g["issues"]]
    assert len(issues) == len(set(issues))
    assert f'<span class="planned-total">{len(issues)}</span>' in ARTICLE
    plan = ARTICLE[ARTICLE.index('<ul id="planned-groups">'):]
    plan = plan[:plan.index("</ul>")]
    shown = dict(re.findall(r"<li>([^<(]+) \((\d+)\):", plan))
    assert shown == {g["group"]: str(len(g["issues"])) for g in planned}
