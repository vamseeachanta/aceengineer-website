#!/usr/bin/env python3
"""Build one tool's MCP test inputs from the repository root.

Run generate_schema_refusal_tests on a trusted CommonJS tool slug. It reads
inputSchema and example with Node, checks mutations against validate.js and
appends a separate block to the per-tool module. Keep hand checks outside it.
Only top-level number fields fit mcp-server.test.js's overflowFields contract.

The other commands take one reviewed JSON file. Set reviewed to true after
review and pin source_sha256 to the SHA-256 of the exact source file (sha256sum).
Use a parity file for golden cases and a golden file for questions. Examples
of the two shapes, with placeholders for the digest and question:

{"tool":"scatter_workability","reviewed":true,"source_sha256":"...",
 "cases":[{"label":"unequal counts with Hs equal to the column limit",
           "result":{"operability_pct":"$"}, "warnings":[],
           "references":["digitalmodel weather_window_operability (weighted occurrence in a wave scatter diagram)"]}]}

Mirror the complete result, including empty lists. Use "$" for each parity
value and null for an explicitly reviewed null. For an authored refusal
provide just label, arguments and refused (the full text starting with
"Input refused. "). Successful labels must match parity exactly.

{"tool":"scatter_workability","reviewed":true,"source_sha256":"...",
 "questions":[{"case":"unequal counts with Hs equal to the column limit",
               "question":"...", "warning":[],
               "numbers":[{"path":"operability_pct","decimals":null,
                           "unit":"%","tolerance":0}]}]}

Use bracket indices for nested answers, e.g. layers[0].resistance_k_w.
Use the exact golden label for case. Use decimals=null for no rounding,
otherwise 0..100 decimal places, ties to even. Supply [] for no warnings.
A unit must be a key of the units table in tests/mcp-acceptance/score.js.
Existing JSON and generated blocks are protected against replacement, also
against another writer that changes the file while this one writes.
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import json
import math
import os
import re
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None

GOLDEN = Path("tests/js/fixtures/mcp-golden")
PARITY = Path("tests/parity/mcp-parity")
QUESTIONS = Path("tests/mcp-acceptance/questions")
MODULES = Path("tests/js/mcp-tools")
# The scorer that marks the answers, beside this script, whatever the working directory.
SCORER = Path(__file__).resolve().parents[2] / "tests/mcp-acceptance/score.js"
EXAMPLE = "python scripts/reusable/tool_test_builder.py generate_schema_refusal_tests microgrid-load-step-screen --dry"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def fields(row, required, optional=""):
    check(isinstance(row, dict), "expected a JSON object")
    missing = set(required.split()) - row.keys()
    extra = row.keys() - set((required + " " + optional).split())
    check(not missing, f"missing fields {sorted(missing)}")
    check(not extra, f"unexpected fields {sorted(extra)}")


def text(value):
    check(isinstance(value, str) and value.strip(), f"expected nonempty text, got {value!r}")
    return value


def rows(values):
    check(isinstance(values, list) and values, "expected a nonempty list")
    return values


def strings(values):
    check(isinstance(values, list), "expected a list of strings")
    return [text(v) for v in values]


def number(value):
    check(type(value) in (int, float) and math.isfinite(value), f"expected finite number, got {value!r}")
    return value


def unique(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, f"duplicate key or label {key!r}")
        result[key] = value
    return result


def parse_number(token):
    value = number(float(token))
    if value == 0 and re.search("[1-9]", token.lower().split("e")[0]):
        raise ValueError(f"number underflows binary64: {token}")
    return value


def parse_integer(token):
    value = int(token)
    check(int(float(value)) == value, f"integer changes in binary64: {token}")
    return value


def read(path, digest=None):
    check(not path.is_symlink() and path.is_file(), f"missing or unsafe input {path}")
    data = path.read_bytes()
    if digest is not None:
        check(hashlib.sha256(data).hexdigest() == digest, f"{path} differs from reviewed source_sha256")
    doc = json.loads(data.decode("utf-8"), object_pairs_hook=unique,
                     parse_float=parse_number, parse_int=parse_integer, parse_constant=number)
    check(isinstance(doc, dict), f"{path} must contain an object")
    return doc


def reviewed(path, directory, key):
    spec = read(path)
    fields(spec, f"tool reviewed source_sha256 {key}")
    check(spec["reviewed"] is True, f"{path} requires review")
    name = text(spec["tool"])
    check(re.fullmatch("[a-z][a-z0-9_]*", name), f"invalid tool {name}")
    source = directory / f"{name}.json"
    check(source.resolve() == Path.cwd() / source, f"unsafe source path {source}")
    doc = read(source, text(spec["source_sha256"]))
    check(doc.get("tool") == name, f"{source} tool mismatch")
    cases = unique((text(c["label"]), c) for c in rows(doc["cases"]))
    return name, rows(spec[key]), doc, cases


def node(program, data):
    proc = subprocess.run(["node", "-e", program], input=json.dumps(data), text=True,
                          capture_output=True, timeout=10)
    if proc.returncode:
        message = next((s for s in proc.stderr.splitlines() if "Error:" in s), "Node validation failed")
        raise ValueError(message)
    return proc.stdout


# Use the same runtime for computed schemas, number spelling and RegExp syntax
# as Jest. Derive expectations from the schema before checking the validator.
SCHEMA = r"""
const { validate } = require('./mcp-server/validate');
const slug = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const {name, inputSchema: schema, example} = require('./mcp-server/tools/' + slug + '.js');
function check(ok, message) { if (!ok) throw Error(message); }
check(/^[a-z][a-z0-9_]*$/.test(name) && typeof name === 'string', 'invalid tool name');
check(schema?.type === 'object' && schema.properties && example, 'missing input schema or example');
const error = validate(schema, example);
check(!error, 'invalid example: ' + error);
const rows = [], overflow = [];
function add(path, kind, value, expected) {
  const args = structuredClone(example);
  const parent = path.slice(0, -1).reduce((obj, key) => obj[key], args);
  const key = path.at(-1);
  const target = 'a' + path.map(k => '[' + JSON.stringify(k) + ']').join('');
  let change;
  if (kind === 'missing') {
    delete parent[key];
    change = 'delete ' + target;
  } else {
    parent[key] = value;
    change = target + ' = ' + JSON.stringify(value);
  }
  const label = kind + ' ' + path.join('.');
  const message = validate(schema, args);
  check(message?.includes(expected), label + ' failed schema check: ' + message);
  const pattern = expected.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const end = /\d$/.test(expected) ? '(?=[ ,]|$)' : '';
  rows.push('  [' + JSON.stringify(label) + ', a => { ' + change + '; }, new RegExp(' +
            JSON.stringify(pattern + end) + ')],');
}
function walk(s, v, path) {
  const field = path.join('.');
  const types = [].concat(s.type || []).filter(t => t !== 'null');
  if (path.length) {
    check(s.enum ? Array.isArray(s.enum) && s.enum.length : types.length, 'missing type for ' + field);
    const wanted = s.enum ? 'one of' : types.map(t => t === 'integer' ? 'a whole number' : 'a ' + t).join(' or ');
    const excluded = s.enum ? s.enum.map(x => typeof x) : types;
    const wrong = [false, 'wrong type', [], {}].find(x =>
      !excluded.includes(Array.isArray(x) ? 'array' : typeof x));
    check(wrong !== undefined, 'no wrong type for ' + field);
    add(path, 'wrong type', wrong, field + ': must be ' + wanted);
    if (s.enum) return;
    if (types.includes('number') || types.includes('integer')) {
      if (path.length === 1 && types.includes('number')) overflow.push(field);
      for (const [key, rule, direction] of [
        ['minimum', 'at least', -1], ['maximum', 'at most', 1],
        ['exclusiveMinimum', 'greater than', 0], ['exclusiveMaximum', 'less than', 0]
      ]) {
        if (!(key in s)) continue;
        const bound = s[key];
        check(Number.isFinite(bound), 'invalid ' + key + ' for ' + field);
        // Inclusive limits allow relative rounding. Step outside that band.
        let bad = bound + direction * Math.max(1, Math.abs(bound) * 1e-6);
        if (types.includes('integer')) bad = key.endsWith('Maximum') || key === 'maximum'
          ? Math.ceil(bad) : Math.floor(bad);
        check(Number.isFinite(bad), 'no finite mutation for ' + field);
        add(path, key, bad, field + ': must be ' + rule + ' ' + bound);
      }
    }
  }
  if (Array.isArray(v) && v.length && s.items) walk(s.items, v[0], [...path, 0]);
  if (!v || Array.isArray(v) || typeof v !== 'object') return;
  const props = s.properties || {};
  if (s.additionalProperties === false) {
    let key = 'unknown_field';
    while (Object.hasOwn(props, key)) key += '_';
    add([...path, key], 'unknown', true, 'unknown field');
  }
  for (const [key, sub] of Object.entries(props)) {
    check(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) && key !== '__proto__', 'unsafe field ' + key);
    const child = [...path, key];
    if (s.required?.includes(key)) add(child, 'missing', undefined, child.join('.') + ': field required');
    walk(sub, v[key], child);
  }
}
walk(schema, example, []);
check(rows.length, 'no testable fields');
process.stdout.write(JSON.stringify({name, rows, overflow}));
"""

MARKER = "// Generated by tool_test_builder from inputSchema."


def refusals(slug):
    check(re.fullmatch("[a-z][a-z0-9-]*", slug), "expected a tool file slug")
    source = Path("mcp-server/tools") / f"{slug}.js"
    check(source.is_file() and source.resolve() == Path.cwd() / source, f"missing or unsafe tool {source}")
    generated = json.loads(node(SCHEMA, slug))
    name = generated["name"]
    # The older tools already have rows in the shared suite. Loading a second
    # module for one of them would abort the entire Jest suite at startup.
    suite = MODULES.parent / "mcp-server.test.js"
    if suite.exists():
        table = suite.read_text().partition("const BAD_INPUTS = {")[2].partition("\n};")[0]
        check(not re.search(rf"^  {name}: \[", table, re.M), f"{name} already has shared refusal cases")
    target = MODULES / f"{name}.js"
    block = "\n".join([
        MARKER,
        "module.exports.badInputs = [...(module.exports.badInputs || []),",
        *generated["rows"],
        "];",
        "module.exports.overflowFields = [...new Set([...(module.exports.overflowFields || []),",
        f"  ...{json.dumps(generated['overflow'])},",
        "])];", "",
    ])
    check_output(target)
    baseline = target.read_bytes() if target.exists() else None
    original = baseline.decode() if baseline is not None else "'use strict';\n"
    if MARKER in original:
        check(original.count(MARKER) == 1 and block in original,
              f"{target} generated block changed, review before removing it")
        return target, original, baseline
    return target, original + "\n" + block, baseline


def field_name(key):
    check(re.fullmatch(r"[A-Za-z_]\w*", key, re.ASCII)
          and key not in {"__proto__", "prototype", "constructor"}, f"unsafe result field {key}")
    return key


def parts(path):
    check(re.fullmatch(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\[(?:0|[1-9]\d*)\])*", text(path), re.ASCII),
          f"invalid result path {path}")
    for part in re.findall(r"\w+", path):
        yield int(part) if part.isdigit() else field_name(part)


def reconstruct(expected, template):
    """Resolve reviewed structure against flattened parity paths exactly once."""
    check(isinstance(expected, dict) and expected, "missing parity values")
    check(isinstance(template, dict) and template, "expected a result template")
    unused = expected.copy()

    def resolve(shape, path):
        if isinstance(shape, dict):
            return {field_name(key): resolve(child, f"{path}.{key}" if path else key)
                    for key, child in shape.items()}
        if isinstance(shape, list):
            return [resolve(child, f"{path}[{i}]") for i, child in enumerate(shape)]
        check(shape == "$" or shape is None, f"literal result at {path} is forbidden")
        check(path in unused, f"missing parity value at {path}")
        value = unused.pop(path)
        check((value is None) == (shape is None), f"unexpected null or changed value at {path}")
        check(not isinstance(value, (dict, list)), f"expected a parity leaf at {path}")
        return value

    result = resolve(template, "")
    check(not unused, f"unreviewed parity paths {sorted(unused)}")
    return result


def encode(data):
    return json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"


def arguments(case):
    check(isinstance(case["arguments"], dict), "case arguments must be an object")
    return case["arguments"]


def golden(path):
    name, selections, parity, cases = reviewed(path, PARITY, "cases")
    source = parity.get("digitalmodel")
    check(isinstance(source, dict)
          and source.get("repository") == "https://github.com/vamseeachanta/digitalmodel"
          and source.get("commit_is_origin_main") is True
          and isinstance(source.get("commit"), str)
          and re.fullmatch("[0-9a-f]{40}", source["commit"])
          and source["commit"] != "0" * 40, "unverified digitalmodel main provenance")
    functions = strings(rows(parity["ported_from"]))
    check(all(re.fullmatch(r"digitalmodel(?:\.\w+)+", f) for f in functions), "invalid ported_from")
    selected = unique((text(row["label"]), row) for row in selections)
    output = []
    for label, row in selected.items():
        if "refused" in row:
            fields(row, "label arguments refused")
            check(label not in cases and text(row["refused"]).startswith("Input refused. "),
                  f"invalid refusal {label}")
            arguments(row)
            output.append(row)
            continue
        fields(row, "label result warnings references")
        check(label in cases, f"unknown parity case {label}")
        case = cases[label]
        result = reconstruct(case["expected"], row["result"])
        outcome = {"result": result, "warnings": strings(row["warnings"]),
                   "references": strings(row["references"])}
        output.append({"label": label, "arguments": arguments(case), "outcome": outcome})
    check(any("outcome" in c for c in output), "select at least one successful parity case")
    basis = (f"Results from {', '.join(functions)} at digitalmodel main {source['commit']}. "
             "Warnings, references and refusals from the reviewed manifest.")
    return GOLDEN / f"{name}.json", encode({"tool": name, "review_basis": basis, "cases": output})


UNITS = r"""
const file = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(Object.keys(require(file).units)));
"""


@functools.cache
def scorer_units():
    """Own keys of score.js's units table. Inherited keys such as toString are not units."""
    return frozenset(strings(json.loads(node(UNITS, str(SCORER)))))


def answer(name, result, rule):
    """Domain: name nonempty text; result a JSON object or array whose path leaf is a
    finite int or float; rule an object with path (text), decimals (None or int 0..100),
    tolerance (finite int or float) and optional unit (text, a key of score.js units).
    Booleans, None, NaN, complex, dates, durations, Decimal, NumPy scalars and masked
    values fail number() or text(), whose type tests admit only int, float and str."""
    text(name)
    fields(rule, "path decimals tolerance", "unit")
    keys = list(parts(rule["path"]))
    value = result
    for key in keys:
        found = (isinstance(value, list) and isinstance(key, int) and key < len(value)
                 or isinstance(value, dict) and key in value)
        check(found, f"missing result path {rule['path']}")
        value = value[key]
    original = number(value)
    decimals = rule["decimals"]
    if decimals is not None:
        check(type(decimals) is int and 0 <= decimals <= 100, "invalid decimals")
        value = round(original, decimals)
    tolerance = number(rule["tolerance"])
    check(abs(value - original) <= tolerance, f"{rule['path']} outside tolerance")
    answer = {"source": ".".join([name, "result", *map(str, keys)]), "value": value}
    if "unit" in rule:
        unit = text(rule["unit"])
        check(unit in scorer_units(), f"unit {unit!r} is not in the units table of {SCORER.name}, "
              "so the acceptance scorer cannot mark it")
        answer["unit"] = unit
    return {**answer, "tolerance": tolerance}


# Match the acceptance scorer's JavaScript regex dialect and flags.
WARNINGS = r"""
for (const [patterns, warnings] of JSON.parse(require('node:fs').readFileSync(0, 'utf8'))) {
  for (const pattern of patterns) {
    const regex = new RegExp(pattern, 'iu');
    if (regex.test('') || !regex.test(warnings.join('\n'))) throw Error('invalid warning match: ' + pattern);
  }
}
"""


def acceptance(path):
    name, questions, _, cases = reviewed(path, GOLDEN, "questions")
    output, checks = [], []
    seen = set()
    for i, row in enumerate(questions, 1):
        fields(row, "case question numbers warning")
        question = text(row["question"])
        check(question not in seen and name not in question, "duplicate question or tool name in question")
        seen.add(question)
        case = cases.get(text(row["case"]))
        check(case and "outcome" in case and "refused" not in case, f"unknown or refused case {row['case']}")
        outcome = case["outcome"]
        patterns, warnings = strings(row["warning"]), strings(outcome["warnings"])
        check(bool(patterns) == bool(warnings), "warning patterns must reflect golden warnings")
        checks.append([patterns, warnings])
        entry = {"id": f"{name}-{i}", "question": question, "tools": [name],
                 "recorded": [{"name": name, "arguments": arguments(case)}],
                 "numbers": [answer(name, outcome["result"], n) for n in rows(row["numbers"])]}
        if patterns:
            entry["warning"] = patterns
        output.append(entry)
    node(WARNINGS, checks)
    return QUESTIONS / f"{name}.json", encode(output)


def check_output(target):
    check(target.resolve() == Path.cwd() / target and (not target.exists() or target.is_file()),
          f"unsafe output path {target}")


def extends(target, original, data):
    """Only an unchanged file, or a JS module this output appends to, may be written."""
    if data == original:
        return False
    check(target.suffix == ".js" and data.startswith(original),
          f"refusing to replace {target}, review the difference separately")
    return True


def create(target, data):
    """Publish a new file with a hard link, which fails if any writer created it first."""
    stream = NamedTemporaryFile(dir=target.parent, delete=False)
    tmp = Path(stream.name)
    try:
        with stream:
            stream.write(data)
        tmp.chmod(0o644)
        os.link(tmp, target)
        return True
    except FileExistsError:
        check(target.read_bytes() == data, f"{target} changed while writing, review the other output")
        return False
    finally:
        tmp.unlink(missing_ok=True)


def append(target, baseline, data):
    """Read, check and append on one handle under an exclusive lock, then re-read."""
    fd = os.open(target, os.O_RDWR | os.O_APPEND | getattr(os, "O_NOFOLLOW", 0))
    with os.fdopen(fd, "r+b", buffering=0) as handle:
        if fcntl:
            fcntl.flock(handle, fcntl.LOCK_EX)
        else:
            import msvcrt
            # Lock a fixed byte beyond the module so Windows still permits initial
            # reads. Closing this handle releases the lock on either platform.
            handle.seek(1 << 30)
            msvcrt.locking(fd, msvcrt.LK_LOCK, 1)
            handle.seek(0)
        current = handle.read()
        if current == data:
            return False
        check(current == baseline, f"refusing to replace {target}, changed while writing")
        handle.write(data[len(baseline):])
        handle.seek(0)
        check(handle.read() == data, f"{target} changed while writing, review the other output")
        return True


def write(target, content, dry, baseline=...):
    """Domain: target a Path inside the working directory, content nonempty text, dry a
    bool (not 0, 1 or numpy.bool_). The schema builder supplies the authored bytes
    it read, or None for a new module. Other callers snapshot the target here."""
    check(isinstance(target, Path), f"expected an output path, got {target!r}")
    check(type(dry) is bool, f"expected dry true or false, got {dry!r}")
    data = text(content).encode("utf-8")
    check_output(target)
    current = target.read_bytes() if target.exists() else None
    if baseline is not ...:
        check(current == baseline or current == data, f"refusing to replace {target}, changed since generation")
    if current is not None and not extends(target, current, data):
        print(f"unchanged {target}")
        return
    if dry:
        print(f"would write {target}")
        print(content, end="")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    check_output(target)
    # Decide again at the moment of writing. A writer may have acted since the check above.
    written = create(target, data) if current is None else append(target, current, data)
    print(f"{'wrote' if written else 'unchanged'} {target}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter,
                                     epilog="Example: " + EXAMPLE)
    commands = parser.add_subparsers(required=True)
    for command, build, help_text in [
        ("generate_schema_refusal_tests", refusals, "append schema checks to the per-tool JS module"),
        ("build_independent_golden_cases", golden, "assemble results from reviewed digitalmodel parity cases"),
        ("build_acceptance_answer_keys", acceptance, "resolve reviewed questions against golden cases"),
    ]:
        sub = commands.add_parser(command, help=help_text, description=help_text)
        sub.add_argument("source", metavar="SLUG" if build is refusals else "REVIEW.json",
                         type=str if build is refusals else Path)
        sub.add_argument("--dry", action="store_true", help="check and preview without writing")
        sub.set_defaults(build=build)
    args = parser.parse_args()
    try:
        target, content, *baseline = args.build(args.source)
        write(target, content, args.dry, *baseline)
    except KeyError as error:
        parser.error(f"{args.source}: missing field {error}")
    except (ValueError, TypeError, OSError, OverflowError, RecursionError, subprocess.TimeoutExpired) as error:
        parser.error(f"{args.source}: {error}")


if __name__ == "__main__":
    main()
