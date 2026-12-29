#!/usr/bin/env python3
"""Read reviewed mappings and print Markdown. No page, result or gate is changed.

Run from the checkout root after npm ci. Paths inside mappings are relative
to this root. Exit 0 for comparisons in range, 1 for rows needing review,
2 for invalid input or discovery failures. Redirect stdout to save a report.
"""

import argparse
import hashlib
import html
import io
import json
import os
import re
import subprocess
import tarfile
import tempfile
from decimal import Decimal, Inexact, localcontext
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
COMMAND = "uv run python scripts/reusable/page_and_size_checks.py"
EXAMPLES = "tests/python/fixtures/page_and_size_checks/"
DEMO = f"{COMMAND} compare_demo_results {EXAMPLES}demo-checks.yaml"
LISTING = f"{COMMAND} report_tool_listing_cost {EXAMPLES}tools.json"


def unique(pairs):
    result = {}
    for key, value in pairs:
        if not isinstance(key, str) or key in result:
            raise ValueError(f"duplicate or non-string key {key!r}")
        result[key] = value
    return result


class Loader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        return unique(self.construct_pairs(node, deep=deep))

    def compose_node(self, parent, index):
        if self.check_event(yaml.AliasEvent):
            raise ValueError("YAML aliases are not supported")
        return super().compose_node(parent, index)


def number(value):
    if isinstance(value, bool) or not isinstance(value, (int, Decimal)):
        raise ValueError("expected a number")
    if not Decimal(value).is_finite():
        raise ValueError("expected a finite number")
    return Decimal(value)


def decimal(text):
    integer = r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)"
    if not re.fullmatch(rf"[-+]?(?:{integer}(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?", text):
        raise ValueError("expected a single decimal number in the stated unit")
    return number(Decimal(text.replace(",", "")))


# Accept scientific notation such as 1e-6, and keep decimal inputs exact.
Loader.add_implicit_resolver("tag:yaml.org,2002:float", re.compile(r"^[-+]?[0-9]+[eE][-+]?[0-9]+$"),
                             list("+-0123456789"))
for kind in ("int", "float"):
    Loader.add_constructor(f"tag:yaml.org,2002:{kind}", lambda loader, node: decimal(node.value))
DECODER = json.JSONDecoder(object_pairs_hook=unique, parse_float=decimal, parse_constant=decimal)


def read(path, sha256=None):
    data = path.read_bytes()
    if sha256 and hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError("result changed (SHA-256 mismatch)")
    text = data.decode("utf-8")
    if path.suffix == ".json":
        return DECODER.decode(text)
    if path.suffix in (".yaml", ".yml"):
        return yaml.load(text, Loader=Loader)
    raise ValueError(f"expected JSON or YAML: {path}")


def keys(obj, required, optional=()):
    if not isinstance(obj, dict):
        raise ValueError("expected a mapping")
    missing = set(required) - obj.keys()
    extra = obj.keys() - set(required) - set(optional)
    if missing or extra:
        raise ValueError(f"missing fields {sorted(missing)}, unexpected fields {sorted(extra)}")


def string(value):
    if not isinstance(value, str) or not value.strip() or not value.isprintable():
        raise ValueError("expected nonempty single-line text")
    return value


def items(values):
    if not isinstance(values, list) or not values:
        raise ValueError("expected a nonempty list")
    return values


def local(name):
    path = Path(string(name))
    if path.is_absolute() or ".." in path.parts or not path.resolve().is_relative_to(Path.cwd()):
        raise ValueError(f"unsafe path {name}")
    if path.exists() and not path.is_file():
        raise ValueError(f"expected a regular file: {name}")
    return path


def table(headers, rows):
    def line(cells):
        cells = [html.escape(" ".join(str(c).splitlines()), quote=False).replace("|", "&#124;")
                 for c in cells]
        return "| " + " | ".join(cells) + " |"

    return "\n".join(map(line, [headers, ["---"] * len(headers), *rows]))


def run(*args, data=None):
    proc = subprocess.run(args, cwd=ROOT, input=data, capture_output=True, timeout=25,
                          env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": ""})
    if proc.returncode:
        detail = proc.stderr.decode(errors="replace").strip()
        raise ValueError(f"{args[0]} {args[1]} failed: {detail or 'check the baseline ancestry'}")
    return proc.stdout


def field(obj, pointer):
    """Read a JSON Pointer. Missing fields and out-of-range indexes are findings."""
    if not string(pointer).startswith("/") or re.search(r"~(?![01])", pointer):
        raise ValueError(f"invalid JSON Pointer {pointer}")
    for token in pointer[1:].split("/"):
        key = token.replace("~1", "/").replace("~0", "~")
        if isinstance(obj, dict) and key in obj:
            obj = obj[key]
        elif isinstance(obj, list) and re.fullmatch(r"0|[1-9][0-9]*", key) and int(key) < len(obj):
            obj = obj[int(key)]
        else:
            raise ValueError(f"missing field {pointer}")
    return number(obj)


# jsdom comes with the repository's Jest environment. Resource loading and
# page scripts stay disabled. Parse each document once for all its selectors.
SELECT = """
const {JSDOM} = require('jsdom');
const input = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const result = Object.create(null);
for (const {html, selectors} of Object.values(input)) {
  const doc = new JSDOM(html).window.document;
  for (const {name, selector} of selectors) {
    const nodes = doc.querySelectorAll(selector);
    result[name] = nodes.length === 1 ? nodes[0].textContent : nodes.length;
  }
}
process.stdout.write(JSON.stringify(result));
"""


def selections(checks):
    pages = {}
    errors = {}
    for row in checks:
        keys(row, ["name", "page", "selector", "unit", "tolerance", "result"],
             ["format", "chart"])
        name = string(row["name"])
        page = string(row["page"])
        selector = string(row["selector"])
        if page not in pages:
            try:
                pages[page] = {"html": local(page).read_text(encoding="utf-8"), "selectors": []}
            except FileNotFoundError:
                errors[name] = f"missing page {page}"
                continue
        pages[page]["selectors"].append({"name": name, "selector": selector})
    unique((row["name"], None) for row in checks)
    return json.loads(run("node", "-e", SELECT, data=json.dumps(pages).encode())), errors


# Plotly's generated HTML: an optional PLOTLYENV line and getElementById guard
# around one Plotly.newPlot("id", traces, layout[, config]) call with JSON
# arguments. Anything else (comments, other statements, single quotes, a
# second call) cannot be read without executing JavaScript and needs review.
PLOTLY_START = re.compile(
    r'\s*(?:window\.PLOTLYENV\s*=\s*window\.PLOTLYENV\s*\|\|\s*\{\}\s*;\s*)?'
    r'(?:if\s*\(\s*document\.getElementById\(\s*"(?P<guard>[^"\\]+)"\s*\)\s*\)\s*\{\s*)?'
    r'Plotly\.newPlot\(\s*"(?P<id>[^"\\]+)"\s*,\s*')


def plotly_traces(text):
    """Return the traces of the only Plotly call, or raise for any other script."""
    start = PLOTLY_START.match(text)
    if not start:
        raise ValueError("chart script is not one literal Plotly.newPlot call; review the chart")
    arguments, end = [], start.end()
    while True:
        value, end = DECODER.raw_decode(text, end)
        arguments.append(value)
        separator = re.compile(r"\s*,\s*").match(text, end)
        if not separator or len(arguments) == 3:
            break
        end = separator.end()
    closing = r"\s*\)\s*;?\s*" + (r"\}\s*;?\s*" if start["guard"] else "")
    if (len(arguments) < 2 or not re.compile(closing).fullmatch(text, end)
            or start["guard"] not in (None, start["id"])):
        raise ValueError("chart script is not one literal Plotly.newPlot call; review the chart")
    return arguments[0]


def published(row, text):
    if not isinstance(text, str):
        raise ValueError(f"selector matched {text} elements")
    if "chart" in row:
        # A Plotly script or a selected application/json script. Never evaluate JS.
        if re.search(r"\bPlotly\b", text):
            traces = plotly_traces(text)
        else:
            traces = DECODER.decode(text)
        return field(traces, row["chart"])

    template = string(row.get("format", "{value}"))
    if template.count("{value}") != 1:
        raise ValueError("format must contain exactly one {value}")
    before, after = template.replace("{unit}", row["unit"]).split("{value}")
    text = " ".join(text.split())
    if not text.startswith(before) or not text.endswith(after):
        raise ValueError("display format or unit changed")
    return decimal(text[len(before):len(text) - len(after)].replace("−", "-"))


def reference(row, cache):
    spec = row["result"]
    keys(spec, ["file", "sha256", "field", "unit"])
    path = local(spec["file"])
    pin = string(spec["sha256"])
    if not re.fullmatch("[0-9a-f]{64}", pin):
        raise ValueError("expected a SHA-256 pin")
    if string(spec["unit"]) != row["unit"]:
        raise ValueError("unit mismatch")
    if (path, pin) not in cache:
        try:
            cache[path, pin] = read(path, pin)
        except FileNotFoundError:
            raise ValueError(f"missing result {path}") from None
    return field(cache[path, pin], spec["field"])


def compare_demo_results(manifest):
    keys(manifest, ["checks"])
    checks = items(manifest["checks"])
    texts, errors = selections(checks)
    cache = {}
    rows = []
    review = False
    for row in checks:
        name, unit = row["name"], string(row["unit"])
        tolerance = number(row["tolerance"])
        if tolerance < 0 or ("chart" in row and "format" in row):
            raise ValueError(f"{name}: expected nonnegative tolerance and one extraction method")
        actual = expected = delta = "—"
        try:
            if name in errors:
                raise ValueError(errors[name])
            actual = published(row, texts[name])
            expected = reference(row, cache)
            with localcontext() as context:
                context.traps[Inexact] = True
                delta = actual - expected
            if delta.copy_abs() > tolerance:
                raise ValueError("outside tolerance")
            status = "within tolerance"
        except (ValueError, ArithmeticError, yaml.YAMLError) as exc:
            review = True
            status = f"Engineering review: {exc}"
        rows.append([name, unit, actual, expected, delta, tolerance, status])
    print(table(["Check", "Unit", "Published", "Reference", "Published − reference",
                 "Absolute tolerance", "Finding"], rows))
    return int(review)


# Keep serialization and UTF-16 character counts on the same side as the gate.
DISCOVER = """
const {discover} = require('./tests/mcp-acceptance/discovery');
const {listLimit, PER_ADDED_TOOL} = require('./tests/mcp-acceptance/list-limit');
function measure(root) {
  const {createHandler} = require(root + '/mcp-server/server');
  return [false, true].map(modern => {
    const {tools, sizes} = discover(createHandler, modern);
    const entries = Object.fromEntries(tools.map(t => [t.name, JSON.stringify(t).length]));
    const limit = listLimit(tools.map(t => t.name));
    return {entries, ...sizes, limit, headroom: limit - sizes.total};
  });
}
console.log(JSON.stringify([PER_ADDED_TOOL, measure(process.argv[1]), measure('.')]));
"""


def discovery(baseline):
    # Execute only the checkout and a pinned ancestor, never an arbitrary
    # branch, local path or script supplied by a manifest.
    if not re.fullmatch("[0-9a-f]{7,40}", string(baseline)):
        raise ValueError("baseline must be a local ancestor commit SHA")
    revision = run("git", "rev-parse", "--verify", baseline + "^{commit}").decode().strip()
    if not revision.startswith(baseline):
        raise ValueError("baseline does not identify that commit")
    run("git", "merge-base", "--is-ancestor", revision, "HEAD")
    data = run("git", "archive", revision, "mcp-server")
    with tempfile.TemporaryDirectory() as directory, tarfile.open(fileobj=io.BytesIO(data)) as archive:
        for member in archive:
            if member.isdir():
                continue
            path = Path(member.name)
            if not member.isfile() or ".." in path.parts or not path.is_relative_to("mcp-server"):
                raise ValueError("unsafe member in baseline")
            target = directory / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(member).read())
        return json.loads(run("node", "-e", DISCOVER, directory))


def report_tool_listing_cost(manifest):
    keys(manifest, ["baseline", "tools"])
    names = items(manifest["tools"])
    for name in names:
        if not re.fullmatch("[a-z][a-z0-9_]*", string(name)):
            raise ValueError(f"invalid tool name {name}")
    unique((name, None) for name in names)
    allowance, baseline, current = discovery(manifest["baseline"])
    entries, totals = [], []
    review = False
    for protocol, old, new in zip(("legacy", "modern"), baseline, current):
        for name in names:
            if name not in new["entries"]:
                raise ValueError(f"unknown {protocol} tool {name}")
            count = new["entries"][name]
            previous = old["entries"].get(name)
            entries.append([protocol, name, previous if previous is not None else "new",
                            count, f"{count - allowance:+d}"])
        for source, sizes in ((manifest["baseline"], old), ("checkout", new)):
            totals.append([protocol, source, sizes["list"], sizes["instructions"],
                           sizes["total"], sizes["limit"], sizes["headroom"]])
        review |= new["headroom"] <= 0
    print(table(["Protocol", "Tool", "Baseline", "Characters", f"Characters − {allowance}"], entries))
    print()
    print(table(["Protocol", "Source", "List", "Instructions", "Total", "Limit", "Headroom"], totals))
    if review:
        print("\nReview required. The checkout total must be strictly below the limit.")
    return int(review)


def main(argv=None):
    formatter = argparse.RawDescriptionHelpFormatter
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=formatter,
                                     epilog=f"Examples\n  {DEMO}\n  {LISTING}")
    sub = parser.add_subparsers(required=True)
    for action, suffixes, example, description in [
        (compare_demo_results, (".yaml", ".yml"), DEMO,
         "Compare one CSS match per row with a SHA-256 pinned JSON or YAML field. "
         "Use JSON Pointers for field and chart. Use format with {value} and {unit} "
         "for mixed text. Units must agree. Tolerances are absolute."),
        (report_tool_listing_cost, (".json",), LISTING,
         "Measure the checkout and a trusted local ancestor. Supply baseline (commit SHA) "
         "and tools (an array of candidate names). Positive differences use shared space."),
    ]:
        cmd = sub.add_parser(action.__name__, help=description, description=description,
                             formatter_class=formatter, epilog=f"Example\n  {example}")
        cmd.add_argument("manifest", type=Path)
        cmd.set_defaults(action=action, suffixes=suffixes)
    args = parser.parse_args(argv)
    try:
        if not args.manifest.is_file():
            raise ValueError(f"missing or unsafe input file: {args.manifest}")
        if args.manifest.suffix not in args.suffixes:
            raise ValueError(f"expected a {args.suffixes[0]} file")
        return args.action(read(args.manifest))
    except (OSError, ValueError, ArithmeticError, RecursionError, yaml.YAMLError,
            subprocess.TimeoutExpired, tarfile.TarError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    raise SystemExit(main())
