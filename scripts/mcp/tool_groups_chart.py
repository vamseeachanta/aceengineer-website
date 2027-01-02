#!/usr/bin/env python3
"""Count the live Deckhand tools by kind of work and draw the bar chart of the MCP guide.

    python3 scripts/mcp/tool_groups_chart.py                  read tools/list of the public server
    python3 scripts/mcp/tool_groups_chart.py --tools FILE     read a saved tools/list reply instead
    python3 scripts/mcp/tool_groups_chart.py --date 2027-01-31  date of the count (default: today, UTC)

The grouping lives in assets/data/deckhand-tool-groups.json: domain_groups maps the engine domain of
each tool (mcp-server/catalogue.json) to a kind of work, and tool_groups moves single tools. The
script writes the count block of that file, the chart between the tool-groups-chart markers of the
article and the dated total in its summary. A live tool it cannot place stops the script.
"""

import argparse
import datetime
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "assets" / "data" / "deckhand-tool-groups.json"
CATALOGUE = ROOT / "mcp-server" / "catalogue.json"
ARTICLE = ROOT / "content" / "blog" / "aceengineer-mcp-server-engineering-calculations.html"
ENDPOINT = "https://www.aceengineer.com/api/mcp"
START, END = "<!-- tool-groups-chart:start -->", "<!-- tool-groups-chart:end -->"
TOTAL = re.compile(r'(<span class="tool-total">)[^<]*(</span>)')

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]


def long_date(iso):
    d = datetime.date.fromisoformat(iso)
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def live_tools():
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}).encode()
    request = urllib.request.Request(ENDPOINT, data=body, headers={
        "content-type": "application/json", "accept": "application/json, text/event-stream",
        "user-agent": "deckhand-tool-count"})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return json.load(reply)


def tool_names(reply):
    tools = reply["result"]["tools"] if "result" in reply else reply["tools"]
    names = [t["name"] for t in tools]
    if len(set(names)) != len(names):
        raise SystemExit("tools/list repeats a tool name")
    return names


def group_of(name, data, domains):
    if name in data["tool_groups"]:
        return data["tool_groups"][name]
    domain = domains.get(name)
    if domain is None:
        raise KeyError(f"{name}: not in mcp-server/catalogue.json; add it to tool_groups")
    if domain not in data["domain_groups"]:
        raise KeyError(f"{name}: engine domain {domain} has no group in domain_groups")
    return data["domain_groups"][domain]


def count(names, data, domains, date):
    groups = {}
    for name in names:
        groups.setdefault(group_of(name, data, domains), []).append(name)
    rows = [{"group": g, "count": len(t), "tools": sorted(t)} for g, t in groups.items()]
    rows.sort(key=lambda r: (-r["count"], r["group"]))
    return {"date": date, "total": len(names), "groups": rows}


def finding(block):
    first, second = block["groups"][0], block["groups"][1]
    when = f"(tools/list, {long_date(block['date'])})"
    if first["count"] == second["count"]:
        return (f"{first['group']}, and {second['group'].lower()}, lead with {first['count']} "
                f"of the {block['total']} live tools each {when}")
    return (f"{first['group']} leads with {first['count']} of the {block['total']} live tools, "
            f"then {second['group'].lower()} with {second['count']} {when}")


def render(block):
    """Figure with a horizontal bar chart, largest group first, the count at each bar."""
    rows = block["groups"]
    label_w, bar_x, bar_max, row_h, top = 290, 300, 320, 30, 8
    width, height = 680, top + row_h * len(rows) + 8
    peak = max(r["count"] for r in rows)
    title = finding(block)
    desc = "; ".join(f"{r['group']} {r['count']}" for r in rows)
    out = [
        '<figure id="fig-tools">',
        f"<figcaption>{html.escape(title)}</figcaption>",
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-labelledby="fig-tools-title fig-tools-desc"'
        ' style="max-width:680px;height:auto;font:14px \'Segoe UI\',Arial,sans-serif">',
        f'<title id="fig-tools-title">{html.escape(title)}</title>',
        f'<desc id="fig-tools-desc">{html.escape(desc)}. Groups add up to {block["total"]}.</desc>',
    ]
    for i, r in enumerate(rows):
        y = top + i * row_h
        w = round(bar_max * r["count"] / peak, 1)
        out.append(
            f'<text x="{label_w}" y="{y + 19}" text-anchor="end" fill="#1d2430">{html.escape(r["group"])}</text>'
            f'<rect x="{bar_x}" y="{y + 5}" width="{w}" height="20" fill="#2f5d8a"/>'
            f'<text x="{bar_x + w + 6}" y="{y + 19}" fill="#1d2430" font-weight="600">{r["count"]}</text>')
    out += ["</svg>",
            f'<p class="source">Count of the tools/list reply of the public server on {long_date(block["date"])}. '
            'Each tool is in one group. Grouping: <a href="https://github.com/vamseeachanta/aceengineer-website/blob/main/'
            'assets/data/deckhand-tool-groups.json">deckhand-tool-groups.json</a>; chart drawn by '
            '<a href="https://github.com/vamseeachanta/aceengineer-website/blob/main/scripts/mcp/tool_groups_chart.py">'
            'tool_groups_chart.py</a>.</p>',
            "</figure>"]
    return "\n".join(out)


def write_article(text, block):
    if START not in text or END not in text or not TOTAL.search(text):
        raise SystemExit("article lacks the tool-groups-chart markers or the tool-total span")
    head, rest = text.split(START, 1)
    _, tail = rest.split(END, 1)
    text = f"{head}{START}\n{render(block)}\n{END}{tail}"
    total = f"{block['total']} tools on {long_date(block['date'])}"
    return TOTAL.sub(lambda m: f"{m.group(1)}{total}{m.group(2)}", text)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--tools", type=Path, help="saved tools/list reply (JSON)")
    parser.add_argument("--date", default=datetime.datetime.now(datetime.timezone.utc).date().isoformat())
    args = parser.parse_args(argv)
    reply = json.loads(args.tools.read_text()) if args.tools else live_tools()
    data = json.loads(DATA.read_text())
    domains = {t["name"]: t["domain"] for t in json.loads(CATALOGUE.read_text())["tools"]}
    try:
        block = count(tool_names(reply), data, domains, args.date)
    except KeyError as error:
        raise SystemExit(error.args[0])
    data["count"] = block
    DATA.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    ARTICLE.write_text(write_article(ARTICLE.read_text(), block))
    for r in block["groups"]:
        print(f"{r['count']:4d}  {r['group']}")
    print(f"{block['total']:4d}  total, {block['date']}")


if __name__ == "__main__":
    sys.exit(main())
