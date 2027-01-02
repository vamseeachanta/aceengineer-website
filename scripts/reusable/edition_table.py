"""Render the MCP edition table from the catalogue and reviewed citation labels.

Supply a YAML or JSON mapping from tool name to label, in display order.
To change an existing basis, supply {label: ..., edition_basis: ...} for that
tool after review. The reviewed text must match the catalogue exactly.
To remove a published row, supply {remove: ...} with the row's published
edition_basis after review; the catalogue must no longer record a basis.

Accepted input: labels and bases are text that cell() accepts; a catalogue
edition_basis may also be null (the tool cites no standard). Everything else,
including booleans, NaN, dates, times, numbers and bytes, is refused.
"""

import argparse
import html
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory

import yaml

ROOT = Path(__file__).resolve().parents[2]
HEADER = "| Tool | Standard and edition named in `citations` | `edition_basis` |"
SEPARATOR = "|---|---|---|"
ROW = re.compile(r"\| `([a-z0-9_]+)` \| [^|]+ \| ([^|]+) \|")
EXAMPLE = "uv run python scripts/reusable/edition_table.py render scripts/reusable/editions.yaml --dry"


def unique_mapping(pairs):
    result = {}
    for key, value in pairs:
        if not isinstance(key, str) or key in result:
            raise ValueError(f"invalid or duplicate key {key!r}")
        result[key] = value
    return result


class LabelLoader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        return unique_mapping(self.construct_pairs(node, deep=deep))


def read_mapping(path):
    if not path.is_file():
        raise ValueError(f"missing or invalid input file {path}")
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        data = json.loads(text, object_pairs_hook=unique_mapping)
    elif path.suffix in {".yaml", ".yml"}:
        data = yaml.load(text, Loader=LabelLoader)
    else:
        raise ValueError(f"{path} must be JSON or YAML")
    if not isinstance(data, dict):
        raise ValueError(f"{path} must contain a mapping")
    return data


def cell(value, field):
    if (
        not isinstance(value, str) or not value or value.strip() != value
        or not value.isprintable() or re.search(r"[|<>\\]|\]\(", value)
    ):
        raise ValueError(f"{field} must be a non-empty, single safe Markdown cell")
    return value


def catalogue_bases(catalogue):
    tools = catalogue.get("tools")
    if not isinstance(tools, list) or not tools:
        raise ValueError("catalogue must contain a non-empty tools list")
    bases = {}
    for index, tool in enumerate(tools):
        name = tool.get("name") if isinstance(tool, dict) else None
        if not isinstance(name, str) or not re.fullmatch("[a-z0-9_]+", name):
            raise ValueError(f"invalid tool name at tools[{index}]")
        if name in bases:
            raise ValueError(f"duplicate tool {name}")
        if "edition_basis" not in tool:
            raise ValueError(f"{name} is missing edition_basis")
        basis = tool["edition_basis"]
        bases[name] = None if basis is None else cell(basis, f"{name}.edition_basis")
    return {name: basis for name, basis in bases.items() if basis is not None}


def locate_table(lines):
    headers = [i for i, line in enumerate(lines) if line.rstrip("\r\n") == HEADER]
    if len(headers) != 1:
        raise ValueError("expected exactly one edition_basis table header")
    start = headers[0]
    end = start + 2
    if end > len(lines) or lines[end - 1].rstrip("\r\n") != SEPARATOR:
        raise ValueError("invalid edition_basis table separator")

    # Stop at the blank line before the caption. Never consume unrecognised prose.
    previous = {}
    while end < len(lines) and lines[end].strip():
        row = ROW.fullmatch(lines[end].rstrip("\r\n"))
        if not row or row[1] in previous:
            raise ValueError(f"malformed or duplicate edition row at line {end + 1}")
        previous[row[1]] = row[2]
        end += 1

    # A blank line inside the table would otherwise leave old rows in the prose.
    # Markdown rows can omit either outer pipe, format or escape the tool name and
    # leave cells empty, so any pipe in the next non-blank line is refused, escaped
    # (\|) or as an HTML character reference (&#124;, &vert;). The caption has none.
    next_line = next((line for line in lines[end:] if line.strip()), "")
    if "|" in html.unescape(next_line):
        raise ValueError("unexpected blank line inside the edition table")
    return start, end, previous


def removals(previous, bases, labels):
    """Names whose published row a reviewed {remove: <published basis>} entry deletes."""
    removed = set()
    for name, label in labels.items():
        if isinstance(label, dict) and "remove" in label:
            if set(label) != {"remove"} or name in bases:
                raise ValueError(f"{name} cannot be removed while the catalogue records a basis")
            confirmed = cell(label["remove"], f"{name}.remove")
            if name in previous and previous[name] != confirmed:
                raise ValueError(f"{name}.remove must repeat the published edition_basis exactly")
            removed.add(name)
    unconfirmed = previous.keys() - labels.keys()
    if unconfirmed:
        raise ValueError(
            "published rows would be deleted without review for " + ", ".join(sorted(unconfirmed))
            + ". Supply {remove: <published edition_basis>} for each"
        )
    return removed


def render(document, bases, labels):
    lines = document.splitlines(keepends=True)
    start, end, previous = locate_table(lines)
    removed = removals(previous, bases, labels)
    missing = bases.keys() - labels.keys()
    extra = labels.keys() - bases.keys() - removed
    if missing:
        raise ValueError("missing reviewed labels for " + ", ".join(sorted(missing)))
    if extra:
        raise ValueError("labels without a catalogue basis for " + ", ".join(sorted(extra)))

    rows = []
    for name, label in labels.items():
        if name in removed:
            continue
        basis = bases[name]
        if isinstance(label, dict):
            if set(label) != {"label", "edition_basis"} or label["edition_basis"] != basis:
                raise ValueError(f"{name} requires a label and the exact catalogue edition_basis")
            label = label["label"]
        elif name in previous and previous[name] != basis:
            raise ValueError(f"{name} changed basis. Supply reviewed label and edition_basis")
        rows.append(f"| `{name}` | {cell(label, name + ' label')} | {basis} |")

    newline = "\r\n" if lines[start].endswith("\r\n") else "\n"
    table = newline.join([HEADER, SEPARATOR, *rows])
    if end < len(lines) or document.endswith("\n"):
        table += newline
    return "".join(lines[:start]) + table + "".join(lines[end:]), table


def update(path, bases, labels, dry):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"expected an existing regular Markdown file at {path}")
    original = path.read_bytes().decode("utf-8")
    result, table = render(original, bases, labels)
    if dry:
        print(table, end="")
    elif result != original:
        # Replace only after the complete document has been written successfully.
        with TemporaryDirectory(dir=path.parent) as directory:
            temporary = Path(directory) / path.name
            temporary.write_bytes(result.encode("utf-8"))
            temporary.chmod(path.stat().st_mode)
            temporary.replace(path)


def main():
    help_text = dict(description=__doc__, epilog="Example: " + EXAMPLE,
                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser = argparse.ArgumentParser(**help_text)
    commands = parser.add_subparsers(required=True)
    command = commands.add_parser("render", help="refresh the edition table", **help_text)
    command.add_argument("labels", type=Path, help="reviewed YAML or JSON labels")
    command.add_argument("--catalogue", type=Path, default=ROOT / "mcp-server/catalogue.json")
    command.add_argument("--examples", type=Path, default=ROOT / "docs/mcp/EXAMPLES.md")
    command.add_argument("--dry", action="store_true", help="print the table without writing")
    args = parser.parse_args()
    try:
        bases = catalogue_bases(read_mapping(args.catalogue))
        update(args.examples, bases, read_mapping(args.labels), args.dry)
    except (OSError, ValueError, yaml.YAMLError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
