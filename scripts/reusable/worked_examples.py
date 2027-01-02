#!/usr/bin/env python3
"""Render MCP tool pages from reviewed cases, or replay the two local lookups.

Use an authored page with Prompt:, Arguments: and Result: sections. The
two json fences can be empty. The golden fixture is the only source for
engineering values. For lookup changes, inspect --dry and supply the reviewed
path-to-[old, new] object with --reviewed. No review file is ever generated.
"""

import argparse
import difflib
import json
import math
import re
import subprocess
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GOLDEN = Path("tests/js/fixtures/mcp-golden")
QUESTIONS = Path("tests/mcp-acceptance/questions")
PAGES = Path("docs/mcp/tools")
LOOKUPS = ("find_tool", "deckhand_status")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    file = ROOT / path
    require(file.resolve() == file and file.is_file() and file.stat().st_nlink == 1,
            f"{path}: missing or linked file")
    return file.read_bytes().decode("utf-8")


def parse(text, source):
    def unique(pairs):
        obj = dict(pairs)
        require(len(obj) == len(pairs), "duplicate key")
        return obj

    def number(token):
        value = float(token)
        require(math.isfinite(value) and Decimal(str(value)) == Decimal(token),
                f"unsafe or lossy number {token}")
        return value

    try:
        return json.loads(text, object_pairs_hook=unique, parse_float=number, parse_constant=number)
    except ValueError as exc:
        raise ValueError(f"{source}: {exc}") from exc


def dump(value, indent=2):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, indent=indent)


def example(data, tool):
    require(data["tool"] == tool and data["review_basis"].strip(), "wrong tool or missing review basis")
    require(isinstance(data["cases"], list), "expected a list of cases")
    first = None
    for case in data["cases"]:
        require(case.get("tool", tool) == tool and isinstance(case["arguments"], dict),
                "wrong tool or invalid arguments")
        require(("outcome" in case) != ("refused" in case), "expected either outcome or refusal")
        if "refused" in case:
            require(isinstance(case["refused"], str) and case["refused"].strip(), "empty refusal")
            continue
        outcome = case["outcome"]
        require(isinstance(outcome["result"], dict) and outcome["result"], "expected a result object")
        warnings = outcome["warnings"]
        require(isinstance(warnings, list) and all(
            isinstance(w, str) and w.strip() and w.splitlines() == [w] for w in warnings
        ), "expected single-line warnings")
        if first is None:
            first = case
    require(first is not None, "no successful case")
    return first


def render(page, tool, case):
    """Only the two JSON bodies and the Warning lines belong to the renderer."""
    labels = re.findall(r"^(?:# .*|Prompt:|Arguments:|Result:|```.*)$", page, re.M)
    require(labels == [f"# `{tool}`", "Prompt:", "Arguments:", "```json", "```",
                       "Result:", "```json", "```"] and re.search(r"^Prompt:\n+> .+", page, re.M),
            "expected the tool heading, prompt and two labelled JSON fences")
    blocks = list(re.finditer(r"^```json\n(.*?)^```$", page, re.M | re.S))
    outcome = case["outcome"]
    tail = page[blocks[1].end():]
    # Some authors put the hand check between the result and the warnings.
    warnings = list(re.finditer(r"^Warning: .*?$", tail, re.M))
    require(len(warnings) == len(re.findall(r"^Warning:", page, re.M)), "misplaced warning")
    lines = [f"Warning: {w}" for w in outcome["warnings"]]
    if warnings:
        start, end = warnings[0].start(), warnings[-1].end()
        require(all(not tail[a.end():b.start()].strip() for a, b in zip(warnings, warnings[1:])),
                "prose between warning lines")
        if [w.group() for w in warnings] != lines:
            if not lines and tail[:start].endswith("\n\n"):
                start -= 2
            tail = tail[:start] + "\n\n".join(lines) + tail[end:]
    elif lines:
        tail = "\n\n" + "\n\n".join(lines) + tail
    page = page[:blocks[1].end()] + tail
    for block, value in reversed(list(zip(blocks, [case["arguments"], outcome["result"]]))):
        old = block[1].strip()
        if old:
            current = parse(old, "page JSON")
            require(isinstance(current, dict), "page JSON must be an object")
            # Preserve equivalent formatting, but never equate true with 1.
            if current == value and dict(numbers(current, "")) == dict(numbers(value, "")):
                continue
        page = page[:block.start(1)] + dump(value) + "\n" + page[block.end(1):]
    return page


# Use the actual offline handler. The live checker pins match order and refusal
# text independently of scores. The picture checker reads parity fixtures: a built
# picture must match them, and without one the server makes its rows from them.
REPLAY = """
const fs = require('fs');
const {createSession} = require('./mcp-server/local');
const {checkCase} = require('./scripts/mcp-live-check');
const {catalogueProblems} = require('./scripts/mcp/build-catalogue');
const {checkSnapshot, checkReleaseDates} = require('./scripts/mcp/build-deckhand-status');
const {BUILT_FILE, readDates} = require('./mcp-server/deckhand-picture');
const {tool, cases, requests} = JSON.parse(fs.readFileSync(0, 'utf8'));
const {pictureProblems} = require('./scripts/mcp/deckhand-picture');
const problems = [
  ...catalogueProblems(require('./mcp-server/catalogue.json')),
  ...checkSnapshot(require('./mcp-server/data/deckhand_status.json')),
  ...(tool === 'deckhand_status' ? checkReleaseDates(readDates()) : []),
  ...(fs.existsSync(BUILT_FILE) ? pictureProblems(JSON.parse(fs.readFileSync(BUILT_FILE, 'utf8'))) : []),
];
if (problems.length) throw Error(problems.join('\\n'));
const {handleLine} = createSession();
function call(args, id, golden) {
  const params = {name: tool, arguments: args};
  const line = JSON.stringify({jsonrpc: '2.0', id, method: 'tools/call', params});
  const {result: reply} = JSON.parse(handleLine(line));
  if (golden && (golden.refused || tool === 'find_tool')) {
    const errors = checkCase(reply, {...golden, tool});
    if (errors.length) throw Error(golden.label + ': ' + errors.join(', '));
    if (golden.refused) return null;
  }
  if (reply.isError !== false) throw Error(reply.content[0].text);
  const {result, warnings, method} = reply.structuredContent;
  return {result, warnings, references: method.references};
}
const replay = () => [
  cases.map((c, i) => call(c.arguments, i, c)),
  requests.map((args, i) => call(args, cases.length + i)),
];
// Check the real release above, then render the same small example on every checkout.
const results = tool === 'deckhand_status'
  ? require('./tests/js/fixtures/deckhand-status').withExampleRegistry(replay) : replay();
console.log(JSON.stringify(results));
"""


def replay(tool, data, questions):
    """Replay reviewed lookup cases and single-call questions. Benchmark rows are pairs of nonempty strings."""
    require(isinstance(tool, str) and tool in LOOKUPS, "invalid lookup name")
    require(isinstance(data, dict) and isinstance(data.get("cases"), list), "invalid reviewed cases")
    requests = []
    require(isinstance(questions, list) and questions, "missing acceptance questions")
    for q in questions:
        require(isinstance(q, dict) and q.get("tools") == [tool] and isinstance(q.get("recorded"), list)
                and len(q["recorded"]) == 1, "ambiguous acceptance question")
        request = q["recorded"][0]
        require(isinstance(request, dict) and request.get("name") == tool and isinstance(request.get("arguments"), dict),
                "wrong recorded lookup")
        requests.append(request["arguments"])
    benchmark = []
    if tool == "find_tool":
        source = Path("tests/js/fixtures/find-tool-requests.json")
        fixture = parse(read(source), source)
        benchmark = fixture.get("requests") if isinstance(fixture, dict) else None
        require(isinstance(benchmark, list) and benchmark and all(
            isinstance(pair, list) and len(pair) == 2
            and all(isinstance(word, str) and word.strip() and word.isprintable() for word in pair)
            and re.fullmatch(r"[a-z][a-z0-9_]*", pair[1])
            for pair in benchmark
        ), "invalid discovery benchmark")
        requests.extend({"job": job} for job, _ in benchmark)
    payload = dict(tool=tool, cases=data["cases"], requests=requests)
    run = subprocess.run(["node", "-e", REPLAY], input=dump(payload), cwd=ROOT, timeout=30,
                         capture_output=True, encoding="utf-8")
    require(run.returncode == 0, run.stderr.strip() or "local MCP replay failed")
    outcomes, replies = parse(run.stdout, "local MCP")
    for case, outcome in zip(data["cases"], outcomes, strict=True):
        if outcome is not None:
            require(case["outcome"]["references"] == outcome["references"], "references changed")
            case["outcome"].update(outcome)
    for q, reply in zip(questions, replies[:len(questions)], strict=True):
        refresh_counts(tool, q["numbers"], reply["result"])
    if benchmark:
        ranks = [[match["tool"] for match in reply["result"]["matches"]]
                 for reply in replies[len(questions):]]
        scores = []
        for k in (1, 3):
            hits = sum(expected in tools[:k] for (_, expected), tools in zip(benchmark, ranks, strict=True))
            scores.append(f"{hits}/{len(ranks)} (hit@{k} {100 * hits / len(ranks):.1f} %)")
        return " and ".join(scores)


def refresh_counts(tool, rows, result):
    require(isinstance(rows, list), "invalid acceptance numbers")
    for row in rows:
        source = row["source"]
        if tool == "find_tool" and re.fullmatch(r"find_tool\.result\.matches\.\d+\.rank", source):
            rank = result["matches"][int(source.split(".")[3])]["rank"]
            require(type(row["value"]) is int and rank == row["value"], f"{source}: rank differs")
            continue
        require(source.startswith(f"{tool}.result."), f"wrong source {source}")
        key = source.removeprefix(f"{tool}.result.")
        if tool == "deckhand_status" and re.fullmatch(r"counts\.\w+\.\w+", key):
            _, stage, field = key.split(".")
            count = result["counts"][stage][field]
        elif tool == "find_tool" and key == "catalogue_tools":
            count = result[key]
        else:
            raise ValueError(f"unsupported acceptance count {source}")
        field = "example_value" if tool == "deckhand_status" else "value"
        require(type(count) is int and type(row[field]) is int, f"invalid count {source}")
        row[field] = count


def numbers(value, path):
    """Index numeric leaves only. Escape dots in keys so paths cannot collide."""
    if isinstance(value, (list, dict)):
        for key, child in (enumerate(value) if isinstance(value, list) else value.items()):
            name = str(key).replace("~", "~0").replace(".", "~1")
            yield from numbers(child, f"{path}.{name}")
    elif type(value) in (float, int):
        yield path, value


def plan(tool, refresh, changes, reviews):
    """Plan a named tool update with a Boolean refresh switch and mutable change and review dictionaries."""
    require(isinstance(tool, str) and re.fullmatch("[a-z][a-z0-9_]*", tool), "invalid tool name")
    require(type(refresh) is bool and (not refresh or tool in LOOKUPS), "invalid lookup refresh")
    require(isinstance(changes, dict) and isinstance(reviews, dict), "expected change and review dictionaries")
    rates = None
    fixture = GOLDEN / f"{tool}.json"
    original = read(fixture)
    data = parse(original, fixture)
    first = example(data, tool)
    if refresh:
        acceptance = QUESTIONS / f"{tool}.json"
        text = read(acceptance)
        questions = parse(text, acceptance)
        records = {"cases": data["cases"], "questions": questions}
        before = dict(numbers(records, tool))
        rates = replay(tool, data, questions)
        first = example(data, tool)
        after = dict(numbers(records, tool))
        for key in sorted(before.keys() | after.keys()):
            if before.get(key) != after.get(key):
                reviews[key] = [before.get(key), after.get(key)]
        if data != parse(original, fixture):
            changes[fixture] = original, dump(data, 1) + "\n"
        if questions != parse(text, acceptance):
            changes[acceptance] = text, dump(questions) + "\n"
    path = PAGES / f"{tool}.md"
    page = read(path)
    rendered = render(page, tool, first)
    if rates:
        rendered, count = re.subn(r"^The benchmark returned .*?$", f"The benchmark returned {rates}.",
                                  rendered, flags=re.M)
        require(count == 1, "expected one discovery benchmark line")
    changes[path] = page, rendered


def check_review(path, reviews, dry):
    if dry and reviews:
        print("Numeric changes requiring review:")
        print(dump(reviews))
    if not path:
        require(dry or not reviews, "changed numbers need --reviewed JSON (inspect --dry)")
        return
    approved = parse(path.read_text(encoding="utf-8"), path)
    require(isinstance(approved, dict) and all(
        isinstance(pair, list) and len(pair) == 2 and
        all(n is None or type(n) in (int, float) for n in pair)
        for pair in approved.values()
    ), "expected a reviewed JSON object of numeric [old, new] pairs")
    # Reusing the same file after a successful run is a no-op.
    require(not reviews or approved == reviews, "numeric changes differ from reviewed input")


def write(changes, dry):
    for path, (old, new) in changes.items():
        if old == new:
            continue
        if dry:
            print("".join(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                                               str(path), str(path))), end="")
        else:
            (ROOT / path).write_bytes(new.encode("utf-8"))
            print(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], epilog=(
        "Example: python scripts/reusable/worked_examples.py render_mcp_worked_examples wave_number --dry"))
    commands = parser.add_subparsers(required=True, dest="command")
    pages = commands.add_parser("render_mcp_worked_examples", help="fill existing Markdown templates")
    pages.add_argument("tools", nargs="+", help="tool name matching a reviewed golden fixture")
    lookup = commands.add_parser("refresh_lookup_examples", description=__doc__,
                                 help="replay find_tool and deckhand_status")
    lookup.add_argument("tools", nargs="*", help="find_tool or deckhand_status (default both)")
    lookup.add_argument("--reviewed", type=Path, help=(
        "reviewed JSON mapping each changed numeric path shown by --dry to [old, new]. "
        "Only an exact match permits changes to recorded numbers."))
    for sub in (pages, lookup):
        sub.add_argument("--dry", action="store_true", help="print proposed differences without writing")
    args = parser.parse_args()
    changes, reviews = {}, {}
    refresh = args.command == "refresh_lookup_examples"
    tool = "input"
    try:
        if refresh:
            for path in ("mcp-server/catalogue.json", "mcp-server/data/deckhand_status.json"):
                parse(read(path), path)
        for tool in dict.fromkeys(args.tools or LOOKUPS):
            require(re.fullmatch("[a-z][a-z0-9_]*", tool), "invalid tool name")
            require(not refresh or tool in LOOKUPS, "only find_tool and deckhand_status may be replayed")
            plan(tool, refresh, changes, reviews)
        if refresh:
            check_review(args.reviewed, reviews, args.dry)
        write(changes, args.dry)
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError,
            subprocess.TimeoutExpired) as exc:
        parser.error(f"{tool}: {exc}")


if __name__ == "__main__":
    main()
