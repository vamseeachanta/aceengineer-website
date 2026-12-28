"""Render one MCP worked example from its first successful golden case.

For a new page, write a Markdown template with the title # `tool_name`,
a quoted prompt (> ...), and the approved explanation. Put a standalone
<!-- worked-example --> line where the arguments, result and warnings go.
Use --template PATH or put the template in docs/mcp/tools/TOOL.md.

For updates the page itself is the template. Warning: lines following the
result belong to the example, even when separated from it by the explanation.
"""

import argparse
import json
import math
import os
import re
import sys
from decimal import Decimal
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[2]
MARKER = "<!-- worked-example -->"
BLOCK = re.compile(r"^(Arguments|Result):\n\n```json\n(.*?)\n```$", re.M | re.S)
WARNINGS = re.compile(r"^Warning: [^\n]*(?:\n\n?Warning: [^\n]*)*", re.M)


def unique_keys(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"duplicate JSON key {key!r}")
        obj[key] = value
    return obj


def number(token):
    # Never round a reference decimal just to fit a Python float.
    value = float(token)
    if not math.isfinite(value) or Decimal(str(value)) != Decimal(token):
        raise ValueError(f"cannot render {token} without loss")
    return int(token[:-2]) if token.endswith(".0") else value


def parse(text):
    return json.loads(
        text, object_pairs_hook=unique_keys, parse_float=number, parse_constant=number
    )


def reference(tool, fixture):
    data = parse(fixture)
    if not isinstance(data, dict) or data.get("tool") != tool:
        raise ValueError(f"expected fixture for {tool}")
    if not isinstance(data.get("cases"), list):
        raise ValueError("expected a cases array")
    for index, case in enumerate(data["cases"], 1):
        if not isinstance(case, dict) or case.get("tool", tool) != tool:
            raise ValueError(f"invalid case {index} for {tool}")
        if case.get("refused") and "outcome" not in case:
            continue
        outcome = case.get("outcome")
        if "refused" in case or not isinstance(outcome, dict):
            raise ValueError(f"case {index} needs an outcome or refusal")
        args, result = case.get("arguments"), outcome.get("result")
        if not isinstance(args, dict) or not isinstance(result, dict):
            raise ValueError(f"case {index} needs arguments and result objects")
        warnings = outcome.get("warnings")
        if not isinstance(warnings, list) or any(
            not isinstance(w, str) or not w.strip() or w.splitlines() != [w] for w in warnings
        ):
            raise ValueError(f"case {index} needs an array of single-line warnings")
        return args, result, warnings
    raise ValueError("no successful reference case")


def pretty(value):
    return json.dumps(value, indent=2, ensure_ascii=False)


def update_warnings(page, end, warnings, warning_text):
    groups = list(WARNINGS.finditer(page))
    if (
        len(groups) > 1 or (groups and groups[0].start() < end)
        or re.search(r"^Warning:(?! )", page, re.M)
    ):
        raise ValueError("expected one group of Warning: lines after the result")
    if not groups:
        return page[:end] + "\n\n" + warning_text + page[end:] if warnings else page

    group = groups[0]
    existing = [line.removeprefix("Warning: ") for line in group[0].splitlines() if line]
    if warnings == existing:
        return page
    start = group.start()
    if not warnings and page[:start].endswith("\n\n"):
        start -= 2
    return page[:start] + warning_text + page[group.end():]


def render(tool, page, example):
    args, result, warnings = example
    if re.findall(r"^# (.*)$", page, re.M) != [f"`{tool}`"]:
        raise ValueError(f"expected page title # `{tool}`")
    prompt = re.search(r"^> \S.*$", page, re.M)
    if not prompt:
        raise ValueError("missing quoted prompt")

    warning_text = "\n\n".join(f"Warning: {w}" for w in warnings)
    marker = re.search(f"^{MARKER}$", page, re.M)
    if marker:
        if (
            marker.start() < prompt.end() or page.count(MARKER) != 1
            or re.search(r"^(Arguments:|Result:|Warning:|```json)", page, re.M)
        ):
            raise ValueError(f"expected one standalone {MARKER} after prompt without existing blocks")
        sections = [
            f"Arguments:\n\n```json\n{pretty(args)}\n```",
            f"Result:\n\n```json\n{pretty(result)}\n```",
        ]
        if warnings:
            sections.append(warning_text)
        return page.replace(MARKER, "\n\n".join(sections))

    blocks = list(BLOCK.finditer(page))
    if (
        [b[1] for b in blocks] != ["Arguments", "Result"]
        or len(re.findall(r"^```json$", page, re.M)) != 2
        or prompt.end() > blocks[0].start()
    ):
        raise ValueError(f"expected Arguments and Result JSON blocks after prompt or {MARKER}")
    page = update_warnings(page, blocks[1].end(), warnings, warning_text)

    # Replace from the end so the earlier offsets remain valid. Compare JSON
    # types explicitly because Python considers True and 1 equal.
    for block, value in zip(reversed(blocks), (result, args)):
        current = parse(block[2])
        if json.dumps(current, sort_keys=True) != json.dumps(value, sort_keys=True):
            page = page[:block.start(2)] + pretty(value) + page[block.end(2):]
    return page


def render_bytes(tool, template, example):
    text = template.decode("utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    if re.search(r"[\r\n]", text.replace(newline, "")):
        raise ValueError("inconsistent line endings")
    page = render(tool, text.replace(newline, "\n"), example)
    return page.replace("\n", newline).encode("utf-8")


def replace_atomically(target, data):
    """Write bytes beside the target, then swap them in so a failure keeps the old page."""
    mode = target.stat().st_mode & 0o777 if target.exists() else 0o644
    stream = NamedTemporaryFile(dir=target.parent, prefix=f".{target.name}.", delete=False)
    tmp = Path(stream.name)
    try:
        with stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        tmp.chmod(mode)
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="Example: python3 scripts/reusable/render_worked_examples.py tug_rom31_speed_thrust --check",
    )
    parser.add_argument("tool", help="tool name without extension")
    parser.add_argument("--template", type=Path, help="Markdown source (default: docs/mcp/tools/TOOL.md)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="fail on drift without writing")
    mode.add_argument("--dry", action="store_true", help="print the rendered page without writing")
    options = parser.parse_args()
    tool = options.tool
    if not re.fullmatch(r"[a-z0-9_]+", tool):
        parser.error("invalid tool name, use lowercase letters, digits and underscores")
    fixture = ROOT / "tests/js/fixtures/mcp-golden" / f"{tool}.json"
    target = ROOT / "docs/mcp/tools" / f"{tool}.md"
    source = options.template or target
    try:
        if fixture.resolve() != fixture or target.resolve() != target or source.is_symlink():
            raise ValueError("refusing symlinked input or output")
        for path in (fixture, source, target):
            if path.exists() and not path.is_file():
                raise ValueError(f"expected a regular file at {path}")
        if target.exists() and target.stat().st_nlink > 1:
            raise ValueError("refusing hard-linked output")
        example = reference(tool, fixture.read_text(encoding="utf-8"))
        template = source.read_bytes()
        current = target.read_bytes() if target.exists() else None
        output = render_bytes(tool, template, example)
        if options.dry:
            sys.stdout.buffer.write(output)
        elif current != output:
            if options.check:
                print(f"{target.name} is missing or stale", file=sys.stderr)
                return 1
            if current is not None and current != template:
                if render_bytes(tool, current, example) != output:
                    raise ValueError("template would overwrite page prose or formatting, use the page itself")
            replace_atomically(target, output)
            print(f"Rendered {target.name}")
    except (ValueError, OSError, RuntimeError) as error:
        parser.error(f"{tool}: {error}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
