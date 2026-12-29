"""Build the per-tool Deckhand files from a trusted local digitalmodel checkout.

Use a pure numeric function with named parameters, straight-line arithmetic,
math calls and a scalar, flat dict or dataclass result. Unsupported Python
fails closed. Input and output 'from' names map fields without changing units.
For a scalar result use 'from: return'. Give one signed monotonic direction
that holds over the example input box. See tests/python/fixtures/new_tool/.
Write example values and bounds as plain finite decimal numbers, optionally
signed or in scientific notation. Omit leading zeros, separators and tags.
Integer literals must have magnitude below 2**53.
The first example becomes the worked example on the docs page. The first
output is the report's primary result. Two intermediate test points complete
the parity set. Node verifies the translation before any file is created.
Use Python with PyYAML and the selected function's dependencies installed.
Review the generated port and run the parity suite before release. Shared
catalogues are left to the repository's separate release tooling.
"""
from __future__ import annotations

import argparse
import ast
import dataclasses
import html
import importlib
import inspect
import json
import keyword
import math
from pathlib import Path
import re
import subprocess
import sys
import textwrap

import yaml

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ("python scripts/reusable/new_tool.py tests/python/fixtures/new_tool/"
           "sling_tension.yaml --digitalmodel ../digitalmodel --out build-sling --dry")
TOL = {"rel": 1e-9, "abs": 0, "basis": "Closed-form arithmetic in binary64 in both engines."}


def require(condition, message):
    if not condition:
        raise ValueError(message)


INT_TAG = "tag:yaml.org,2002:int"
FLOAT_TAG = "tag:yaml.org,2002:float"
DECIMAL_INTEGER = r"(?:0|[1-9][0-9]*)"


class Loader(yaml.SafeLoader):
    """Load tool specs with unambiguous decimal numbers and unique keys."""

    # Replace only this loader's numeric rules. SafeLoader would convert
    # 010 to 8 and 12:30 to 750 before number() sees them.
    yaml_implicit_resolvers = {
        first: [(tag, pattern) for tag, pattern in rules if tag not in (INT_TAG, FLOAT_TAG)]
        for first, rules in yaml.SafeLoader.yaml_implicit_resolvers.items()
    }

    def compose_node(self, parent, index):
        if self.check_event(yaml.AliasEvent):
            raise ValueError("YAML aliases are not supported")
        # Explicit tags bypass implicit resolution, even on quoted strings.
        require(self.peek_event().tag not in (INT_TAG, FLOAT_TAG), "use a plain finite decimal without a YAML tag")
        return super().compose_node(parent, index)

    def construct_mapping(self, node, deep=False):
        result = super().construct_mapping(node, deep)
        require(len(result) == len(node.value), f"duplicate key near line {node.start_mark.line + 1}")
        return result


# Resolve integers first so number() can check their exact binary64 range.
Loader.add_implicit_resolver(INT_TAG, re.compile(rf"^[-+]?{DECIMAL_INTEGER}\Z"), "-+0123456789")
Loader.add_implicit_resolver(
    FLOAT_TAG, re.compile(rf"^[-+]?(?:{DECIMAL_INTEGER}(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?\Z"),
    "-+.0123456789",
)


def keys(data, where, required, optional=()):
    require(isinstance(data, dict) and data, f"{where} needs a nonempty mapping")
    missing = set(required) - data.keys()
    extra = data.keys() - set(required) - set(optional)
    require(not missing and not extra, f"{where}: missing {sorted(missing)}, unexpected {sorted(map(str, extra))}")


def identifier(value):
    require(isinstance(value, str) and re.fullmatch(r"[a-z][a-z0-9_]*", value)
            and not keyword.iskeyword(value) and value not in ("constructor", "prototype"),
            f"unsafe identifier {value!r}")


def line(value, where):
    require(isinstance(value, str) and value.strip() and value.isprintable()
            and not any(c in value for c in "<>\x60"), f"{where} needs one line of plain text")
    return value


def number(value, where):
    require(type(value) in (int, float) and math.isfinite(value)
            and (type(value) is float or abs(value) < 2**53), f"{where} needs a finite binary64 number")
    return value


def read_spec(path):
    spec = yaml.load(path.read_text(encoding="utf8"), Loader=Loader)
    keys(spec, "spec", "name function inputs outputs method limits sources examples direction".split(),
         ["warnings"])
    identifier(spec["name"])
    require(re.fullmatch(r"digitalmodel(?:\.[A-Za-z][A-Za-z0-9_]*){2,}", line(spec["function"], "function")),
            "function must be a public digitalmodel.module.function")
    line(spec["method"], "method")
    for group in ("limits", "sources", "warnings"):
        values = spec.setdefault(group, [])
        require(isinstance(values, list) and (values or group == "warnings"), f"invalid or missing {group}")
        for value in values:
            line(value, group)

    inputs, outputs = spec["inputs"], spec["outputs"]
    require(isinstance(inputs, dict) and inputs and isinstance(outputs, dict) and outputs,
            "inputs and outputs must be nonempty mappings")
    require(not inputs.keys() & outputs.keys(), "input and output names overlap")
    bounds = {"minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"}
    for fields in (inputs, outputs):
        for name, field in fields.items():
            identifier(name)
            keys(field, name, ["unit"], {"from"} | (bounds if fields is inputs else set()))
            unit = line(field["unit"], name + " unit")
            require("[" not in unit and "]" not in unit, f"{name}: omit brackets around unit")
            source = field.setdefault("from", name)
            require(isinstance(source, str) and re.fullmatch("[A-Za-z][A-Za-z0-9_]*", source),
                    f"invalid field mapping for {name}")
            if fields is inputs:
                lo = [number(field[k], name) for k in ("minimum", "exclusiveMinimum") if k in field]
                hi = [number(field[k], name) for k in ("maximum", "exclusiveMaximum") if k in field]
                require(len(lo) <= 1 and len(hi) <= 1 and (lo or hi)
                        and (not lo or not hi or lo[0] < hi[0]), f"{name}: invalid or missing range")
        require(len({f["from"] for f in fields.values()}) == len(fields), "duplicate field mapping")

    examples = spec["examples"]
    require(isinstance(examples, list) and len(examples) == 2, "supply two examples")
    for i, args in enumerate(examples, 1):
        keys(args, f"example {i}", inputs)
        for name, value in args.items():
            number(value, name)
            field = inputs[name]
            require(value >= field.get("minimum", -math.inf) and value <= field.get("maximum", math.inf)
                    and value > field.get("exclusiveMinimum", -math.inf)
                    and value < field.get("exclusiveMaximum", math.inf), f"example {i}: {name} outside range")
    direction = spec["direction"]
    require(isinstance(direction, dict) and len(direction) == 1, "give one input: +/-output direction")
    field, target = next(iter(direction.items()))
    require(field in inputs and isinstance(target, str) and target[:1] in ("+", "-")
            and target[1:] in outputs and examples[0][field] != examples[1][field],
            "direction requires a varying input and a signed output name")
    return spec


def dump(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2)


def engine(spec, repo, parity):
    git = parity.git
    require(Path(git(repo, "rev-parse", "--show-toplevel")) == repo, "expected a digitalmodel checkout root")
    commit = git(repo, "rev-parse", "HEAD")
    require(commit == git(repo, "rev-parse", "origin/main") and not git(repo, "status", "--porcelain"),
            "digitalmodel must be a clean checkout of origin/main")
    sys.path.insert(0, str(repo / "src"))
    module, name = spec["function"].rsplit(".", 1)
    fn = getattr(importlib.import_module(module), name)
    require(inspect.isfunction(fn) and fn.__module__.startswith("digitalmodel."), "expected a digitalmodel function")
    source = Path(inspect.getfile(fn)).resolve().relative_to(repo)
    require(source.parts[:2] == ("src", "digitalmodel"), "function is outside the checkout package")
    git(repo, "ls-files", "--error-unmatch", str(source))
    params = inspect.signature(fn).parameters
    require(all(p.kind in (p.POSITIONAL_OR_KEYWORD, p.KEYWORD_ONLY) for p in params.values()),
            "engine must have named parameters")
    require(set(params) == {f["from"] for f in spec["inputs"].values()},
            f"map every engine parameter exactly once: {list(params)}")
    return fn, {
        "repository": "https://github.com/vamseeachanta/digitalmodel",
        "commit": commit, "commit_is_origin_main": True,
        "source_date": git(repo, "show", "-s", "--format=%cs", "HEAD"),
        "python": sys.version.split()[0],
    }


def adapter_source(spec):
    module, func = spec["function"].rsplit(".", 1)
    mapping = {field["from"]: key for key, field in spec["inputs"].items()}
    outputs = {key: field["from"] for key, field in spec["outputs"].items()}
    return f'''"""Map Deckhand field names to digitalmodel without changing units."""

from dataclasses import asdict, is_dataclass


def {spec["name"]}(args):
    from {module} import {func} as engine

    inputs = {mapping!r}
    outputs = {outputs!r}
    result = engine(**{{param: args[field] for param, field in inputs.items()}})
    if is_dataclass(result):
        result = asdict(result)
    if not isinstance(result, dict):
        result = {{"return": result}}
    if set(result) != set(outputs.values()):
        raise ValueError(f"engine result fields differ from output mapping: {{list(result)}}")
    return {{key: result[field] for key, field in outputs.items()}}
'''


# Translate only the numeric subset that can run in the synchronous Node
# server. Never paste Python source or a YAML formula into JavaScript.
OPS = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/", ast.Pow: "**",
       ast.UAdd: "+", ast.USub: "-", ast.Not: "!", ast.And: "&&", ast.Or: "||",
       ast.Lt: "<", ast.LtE: "<=", ast.Gt: ">", ast.GtE: ">=", ast.Eq: "===",
       ast.NotEq: "!==", ast.IsNot: "!=="}
MATH = {"sin", "cos", "tan", "sqrt", "exp", "log", "log10", "tanh", "atan", "abs"}


def source_tree(fn):
    tree = ast.parse(textwrap.dedent(inspect.getsource(fn))).body[0]
    require(isinstance(tree, ast.FunctionDef) and not tree.decorator_list,
            f"unsupported function {fn.__name__}")
    return tree


def type_guard(test, namespace):
    """Check an engine predicate AST and its globals for type tests on validated JSON numbers."""
    match test:
        case ast.BoolOp(op=ast.Or(), values=values):
            return all(type_guard(v, namespace) for v in values)
        case ast.UnaryOp(op=ast.Not(), operand=ast.Call(func=ast.Name(id="isinstance"), args=[_, cls])):
            return ast.unparse(cls) == "numbers.Real"
        case ast.Call(func=ast.Name(id="isinstance"), keywords=[], args=[ast.Name(), ast.Attribute(
                value=ast.Name(id=alias), attr="ndarray")]):
            # Number.isFinite already excludes arrays. Verify the module binding
            # before skipping this check in digitalmodel's scalar validators.
            numpy = sys.modules.get("numpy")
            return numpy is not None and namespace.get(alias) is numpy
        case ast.Call(func=ast.Name(id="isinstance"), args=[_, cls]):
            return ast.unparse(cls) in ("bool", "(bool, np.bool_)")
        case ast.Call(func=ast.Name(id=name), args=[ast.Name()]) if inspect.isfunction(namespace.get(name)):
            # Optional dependency type checks can only be skipped when the
            # predicate cannot match either kind of JSON number.
            match source_tree(namespace[name]).body:
                case [ast.Assign(targets=[ast.Name(id=alias)], value=ast.Call(
                        func=lookup, args=[ast.Constant(value=str(module))])),
                      ast.Return(value=ast.BoolOp(op=ast.And(), values=[
                          ast.Compare(left=ast.Name(id=left), ops=[ast.IsNot()], comparators=[ast.Constant(value=None)]),
                          ast.Call(func=ast.Name(id="isinstance"), args=[ast.Name(), ast.Attribute(
                              value=ast.Name(id=right), attr=attr)])]))]:
                    if ast.unparse(lookup) == "sys.modules.get" and alias == left == right:
                        package = sys.modules.get(module)
                        return package is None or not any(isinstance(v, getattr(package, attr)) for v in (0, 0.0))
    return False


def port(fn, args, lines, helpers, *, validator=False):
    """Keep scalar helpers as functions, preserving the order of operations."""
    require(fn.__module__.startswith("digitalmodel."), f"unsupported helper {fn.__name__}")
    tree = source_tree(fn)
    scope = dict(args)
    namespace = fn.__globals__

    def call(node, *, check=False):
        helper = namespace.get(node.func.id)
        require(inspect.isfunction(helper), f"unsupported call {node.func.id}")
        signature = inspect.signature(helper)
        require(all(p.kind not in (p.VAR_POSITIONAL, p.VAR_KEYWORD) for p in signature.parameters.values()),
                f"variadic helper {node.func.id} is unsupported")
        bound = signature.bind(*map(expr, node.args), **{kw.arg: expr(kw.value) for kw in node.keywords})
        supplied = set(bound.arguments)
        bound.apply_defaults()
        values = [value if key in supplied else dump(value) for key, value in bound.arguments.items()]
        if helper not in helpers:
            label = f"dm{len(helpers)}_{helper.__name__}"
            helpers[helper] = None
            params = {key: "p_" + key for key in signature.parameters}
            body = [f"function {label}({', '.join(params.values())}) {{"]
            result = port(helper, params, body, helpers, validator=check)
            if not check:
                require(isinstance(result, str), f"{label} must return a scalar")
                body.append(f"  return {result};")
            helpers[helper] = (label, check, "\n".join([*body, "}"]))
        entry = helpers[helper]
        require(entry and entry[1] == check, f"recursive or inconsistent helper {helper.__name__}")
        return f"{entry[0]}({', '.join(values)})"

    def expr(node):
        match node:
            case ast.Name(id=name) if name in scope:
                return scope[name]
            case ast.Constant(value=None | True | False | str()):
                return dump(node.value)
            case ast.Constant(value=value):
                return dump(number(value, "literal"))
            case ast.Attribute(value=ast.Name(id="math"), attr="pi"):
                return "Math.PI"
            case ast.BinOp(left=a, op=op, right=b) if type(op) in OPS:
                operation = f"({expr(a)} {OPS[type(op)]} {expr(b)})"
                # A later reciprocal or exp can turn infinity back into zero.
                return "finite" + operation if isinstance(op, (ast.Div, ast.Pow)) else operation
            case ast.UnaryOp(op=op, operand=a) if type(op) in OPS:
                return f"({OPS[type(op)]}{expr(a)})"
            case ast.BoolOp(op=op, values=values):
                return "(" + f" {OPS[type(op)]} ".join(map(expr, values)) + ")"
            case ast.Compare(left=a, ops=ops, comparators=right):
                parts = [expr(a), *map(expr, right)]
                return "(" + " && ".join(f"{a} {OPS[type(op)]} {b}"
                                         for a, op, b in zip(parts, ops, parts[1:])) + ")"
            case ast.Call(func=target, args=[arg], keywords=[]) if ast.unparse(target) in ("abs", "math.radians", "math.isfinite"):
                method = ast.unparse(target)
                if method == "math.radians":
                    return f"finite({expr(arg)} * (Math.PI / 180))"
                if method == "abs":
                    return f"finite(Math.abs({expr(arg)}))"
                return f"Number.isFinite({expr(arg)})"
            case ast.Call(func=ast.Attribute(value=ast.Name(id="math"), attr=name), args=[arg], keywords=[]) if name in MATH:
                return f"finite(Math.{name}({expr(arg)}))"
            case ast.Call(func=ast.Name()):
                return call(node)
        raise ValueError(f"unsupported expression in {tree.name}: {ast.unparse(node)}")

    def statements():
        for stmt in tree.body:
            # TypeError handlers that only refuse non-numbers are redundant
            # after the explicit finite-number guard on every input.
            match stmt:
                case ast.Try(body=body, handlers=[ast.ExceptHandler(type=ast.Name(id="TypeError"),
                             body=[ast.Raise()])], orelse=[], finalbody=[]):
                    yield from body
                case _:
                    yield stmt

    for stmt in statements():
        match stmt:
            case ast.Expr(value=ast.Constant(value=str())):
                continue
            case ast.For(body=[ast.If(test=test, body=[ast.Raise()], orelse=[])], orelse=[]) if type_guard(test, namespace):
                continue  # JSON Schema and Number.isFinite enforce the numeric type.
            case ast.If(test=test, body=[ast.Raise()], orelse=[]):
                if not type_guard(test, namespace):
                    lines.append(f"  if ({expr(test)}) refuse();")
            case ast.Expr(value=ast.Call(func=ast.Name()) as invocation):
                lines.append(f"  {call(invocation, check=True)};")
            case ast.Assign(targets=[ast.Name(id=name)], value=value):
                js = expr(value)
                var = f"v_{name}"
                require(name not in scope, f"reassignment of {name} is unsupported")
                lines.append(f"  const {var} = {js};")
                scope[name] = var
            case ast.Return(value=value) if not validator and stmt is tree.body[-1]:
                if isinstance(value, ast.Dict):
                    return {ast.literal_eval(k): expr(v) for k, v in zip(value.keys, value.values)}
                if isinstance(value, ast.Call) and isinstance(value.func, ast.Name):
                    cls = namespace.get(value.func.id)
                    if dataclasses.is_dataclass(cls):
                        require(not value.args and not hasattr(cls, "__post_init__"), "unsupported dataclass")
                        return {kw.arg: expr(kw.value) for kw in value.keywords}
                return expr(value)
            case _:
                raise ValueError(f"unsupported statement in {tree.name}: {ast.unparse(stmt)}")
    if not validator:
        raise ValueError(f"{tree.name} has no final return")


def tool_source(spec, fn, commit, path, prompt):
    inputs = spec["inputs"]
    schema = {"type": "object", "additionalProperties": False, "required": list(inputs),
              "properties": {k: {"type": "number", "description": f"[{v['unit']}]",
                                  **{a: b for a, b in v.items() if a not in ("from", "unit")}}
                             for k, v in inputs.items()}}
    lines, helpers = [], {}
    result = port(fn, {v["from"]: f"args.{k}" for k, v in inputs.items()}, lines, helpers)
    functions = "\n\n".join(h[2] for h in helpers.values())
    if isinstance(result, str):
        result = {"return": result}
    require(set(result) == {v["from"] for v in spec["outputs"].values()},
            f"map all engine result fields: {list(result)}")
    fields = ",\n".join(f"    {k}: {result[v['from']]}" for k, v in spec["outputs"].items())
    name = spec["name"]
    title = name.replace("_", " ").capitalize()
    outcome = {"method": spec["method"], "references": spec["sources"], "warnings": spec["warnings"],
               "assumptions": ["Inputs are in the stated units. No unit conversion is applied."],
               "validity_range": spec["limits"],
               "citations": [{"code_id": "digitalmodel", "publisher": "digitalmodel",
                              "revision": commit, "section": spec["function"], "note": spec["method"]}]}
    metadata = {"name": name, "title": title, "description": spec["method"], "inputSchema": schema,
                "example": spec["examples"][0], "portedFrom": [spec["function"]], "source": path, "links": {},
                "catalog": {"label": {"text": title.lower()},
                            "page": {"summary": html.escape(spec["method"]), "basis": html.escape(spec["sources"][0]),
                                     "example": html.escape(prompt)}}}
    return f"""'use strict';

// Generated from {spec['function']} at {commit}.
const {{ RefusedInput, STANDARD_DESIGNATION, EDITION_NOT_ESTABLISHED }} = require('./common');
const metadata = {dump(metadata)};
const outcome = {dump(outcome)};
if (outcome.references.some(s => STANDARD_DESIGNATION.test(s))) metadata.editionBasis = EDITION_NOT_ESTABLISHED;

function refuse() {{
  throw new RefusedInput('Check ' + metadata.inputSchema.required.join(', ') + ' against the numeric range of this method');
}}

function finite(value) {{
  if (!Number.isFinite(value)) refuse();
  return value;
}}

{functions}

function compute(args) {{
  if (!metadata.inputSchema.required.every(key => Number.isFinite(args[key]))) refuse();
{chr(10).join(lines)}
  const result = {{
{fields}
  }};
  if (!Object.values(result).every(Number.isFinite)) refuse();
  return {{ ...outcome, result }};
}}

module.exports = {{ ...metadata, crossCheck: () => null, compute }};
"""


def verify_js(source, cases, refused):
    """Run the port before writing. Only Python supplies expected results."""
    check = """
const { validate } = require('../../mcp-server/validate');
const { fields } = require('../../tests/mcp-acceptance/discovery');
const labels = require('../../scripts/mcp/report-labels');
const tool = module.exports;
for (const args of probes) {
  const issue = validate(tool.inputSchema, args);
  if (issue) throw Error(issue);
}
console.log(JSON.stringify({
  results: probes.map(args => tool.compute(args).result),
  refusal: validate(tool.inputSchema, invalid),
  fields: fields(tool.inputSchema),
  labels,
}));
"""
    js = source + "\nconst probes = " + dump([c["arguments"] for c in cases]) + ";\n"
    js += "const invalid = " + dump(refused) + ";\n" + check
    run = subprocess.run(["node", "-"], cwd=ROOT / "mcp-server/tools", input=js, text=True,
                         capture_output=True, timeout=15, check=True)
    data = json.loads(run.stdout)
    require(data["refusal"], "missing input was accepted")
    for case, actual in zip(cases, data["results"], strict=True):
        for key, expected in case["expected"].items():
            require(math.isclose(actual[key], expected, rel_tol=TOL["rel"]),
                    f"{case['label']}: generated port differs from digitalmodel for {key}")
    return data


def display_unit(unit):
    aliases = {"degrees": "°", "deg": "°", "dimensionless": "1"}
    return re.sub(r"(?<=[ms])([23])\b", lambda m: "²" if m[1] == "2" else "³", aliases.get(unit, unit))


def prompt_for(name, inputs, first):
    terms = []
    for key, field in inputs.items():
        unit = field["unit"]
        suffix = "_" + re.sub("[^a-z0-9]+", "_", unit.lower())
        label = key.removesuffix(suffix).replace("_", " ")
        suffix = "" if unit == "dimensionless" else " " + display_unit(unit)
        terms.append(f"{label} = {first[key]}{suffix}")
    return "Calculate " + name.replace("_", " ") + " with " + ", ".join(terms) + "."


def build(spec, repo, parity):
    fn, provenance = engine(spec, repo, parity)
    name = spec["name"]
    slug = name.replace("_", "-")
    path = f"mcp-server/tools/{slug}.js"
    adapter = adapter_source(spec)
    namespace = {}
    # Only validated identifiers and repr-quoted field names go into this adapter.
    exec(compile(adapter, f"{name}.py", "exec"), namespace)
    first, second = spec["examples"]
    inputs, outputs = spec["inputs"], spec["outputs"]
    prompt = prompt_for(name, inputs, first)
    source = tool_source(spec, fn, provenance["commit"], path, prompt)
    # The suite requires four cases. Probe inside the two examples, never
    # extrapolate or invent defaults. Both engines must accept every probe.
    probes = [{"label": f"Example {i}", "arguments": args} for i, args in enumerate(spec["examples"], 1)]
    for t in (0.25, 0.75):
        args = {k: first[k] + t * (second[k] - first[k]) for k in inputs}
        require(all(args != c["arguments"] for c in probes), "examples too close for four distinct parity inputs")
        probes.append({"label": f"Interpolation at {t:.0%}", "arguments": args})
    entry = {"tool": name, "ported_from": [spec["function"]], "outputs": dict.fromkeys(outputs, TOL), "cases": probes}
    calculate = namespace[name]
    fixture = parity.build_fixture(entry, calculate, provenance)
    cases = fixture["cases"]
    for case in cases:
        for key, value in case["expected"].items():
            number(value, key)
    # Verify the supplied invariant with one input varied at a time.
    varying, target = next(iter(spec["direction"].items()))
    lo, hi = sorted([first[varying], second[varying]])
    for base in (first, second):
        a, b = [number(calculate({**base, varying: x})[target[1:]], target) for x in (lo, hi)]
        require(a <= b if target.startswith("+") else a >= b,
                f"direction {varying}: {target} disagrees with digitalmodel")
    field = next(iter(inputs))
    refused = {k: v for k, v in first.items() if k != field}
    checked = verify_js(source, cases, refused)
    checked["invalid"] = refused
    files = {
        path: source,
        f"scripts/mcp-parity/adapters/{name}.py": adapter,
        f"scripts/mcp-parity/cases/{name}.json": dump(entry),
        f"tests/parity/mcp-parity/{name}.json": dump(fixture),
    }
    files.update(companions(spec, cases, checked, prompt, provenance["commit"]))
    return files


def companions(spec, cases, checked, prompt, commit):
    from render_worked_examples import MARKER, reference, render

    name = spec["name"]
    slug = name.replace("_", "-")
    first, second = spec["examples"]
    inputs, outputs = spec["inputs"], spec["outputs"]
    field = next(iter(inputs))
    example = cases[0]["expected"]
    golden = {"tool": name, "review_basis": f"Computed by {spec['function']} at {commit}.",
              "cases": [{"label": c["label"], "arguments": c["arguments"],
                         "outcome": {"result": c["expected"], "warnings": spec["warnings"],
                                     "references": spec["sources"]}} for c in cases[:2]]}
    golden["cases"].append({"label": f"Missing {field}", "arguments": checked["invalid"], "refused": checked["refusal"]})
    primary = next(iter(outputs))
    question = {"id": name + "-1", "question": prompt, "tools": [name],
                "recorded": [{"name": name, "arguments": first}],
                "numbers": [{"source": f"{name}.result.{primary}", "value": example[primary],
                             "tolerance": abs(example[primary]) * TOL["rel"]}]}
    if spec["warnings"]:
        question["warning"] = [re.sub(r"([.*+?^$(){}|\[\]\\])", r"\\\1", w) for w in spec["warnings"]]
    labels = {}
    for key, field_spec in (inputs | outputs).items():
        unit = field_spec["unit"]
        label = checked["labels"].get(key, [key.replace("_", " ").capitalize(), key, unit])
        require(display_unit(label[2]) == display_unit(unit), f"{key}: conflicts with report unit {label[2]}")
        labels[key] = label
    varying, target = next(iter(spec["direction"].items()))
    ranges = {k: sorted([first[k], second[k]]) for k in inputs}
    descriptions = {"minimum": "at least", "maximum": "at most",
                    "exclusiveMinimum": "greater than", "exclusiveMaximum": "less than"}
    ranges_text = "\n".join(f"- `{k}` [{v['unit']}] " + ", ".join(
        f"{descriptions[bound]} {value}" for bound, value in v.items() if bound not in ("unit", "from"))
        for k, v in inputs.items())
    docs = [f"# `{name}`", spec["method"], *spec["limits"], f"> {prompt}",
            MARKER, "## Inputs", ranges_text,
            "## Results", "\n".join(f"- `{k}` [{v['unit']}]" for k, v in outputs.items()),
            "## Sources", *spec["sources"], golden["review_basis"]]
    golden_json = dump(golden)
    return {
        f"docs/mcp/tools/{name}.md": render(name, "\n\n".join(docs), reference(name, golden_json)),
        f"tests/js/fixtures/mcp-golden/{name}.json": golden_json,
        f"tests/js/fixtures/mcp-discovery/{name}.json": dump({"guidance": [spec["method"]], "fields": checked["fields"]}),
        f"tests/mcp-acceptance/questions/{name}.json": dump([question]),
        f"tests/js/mcp-tools/{name}.js": f"""'use strict';

module.exports = {{
  badInputs: [
    ['missing {field}', a => {{ delete a.{field}; }}, /{field}: field required/],
    ['text {field}', a => {{ a.{field} = 'invalid'; }}, /{field}: must be a number/],
  ],
  overflowFields: {json.dumps(list(inputs))},
}};
""",
        f"tests/js/mcp-tool-{slug}.test.js": f"""'use strict';

const {{ server }} = require('./mcp-tools/_helpers');
const {{ cases }} = require('./fixtures/mcp-golden/{name}.json');

test.each(cases.filter(c => c.outcome))('{name} $label', c => {{
  const answer = server().call('{name}', c.arguments).structuredContent;
  expect(answer.code.ported_from.functions).toEqual(['{spec["function"]}']);
  for (const [key, value] of Object.entries(c.outcome.result)) {{
    expect(Math.abs(answer.result[key] - value)).toBeLessThanOrEqual(Math.abs(value) * {TOL["rel"]});
  }}
}});
""",
        f"tests/js/mcp-properties/{name}.js": f"""'use strict';

const {{ uniform }} = require('./_helpers');
const ranges = {dump(ranges)};

module.exports = {{
  cases: r => Object.fromEntries(Object.entries(ranges).map(([k, bounds]) => [k, uniform(r, ...bounds)])),
  dirs: {{ {varying}: ['{target}'] }},
  step: {{ {varying}: x => x + (ranges.{varying}[1] - x) / 2 }},
}};
""",
        f"scripts/mcp/report-tools/{name}.js": f"""'use strict';

module.exports = {{
  labels: {textwrap.indent(dump(labels), "  ").lstrip()},
  primary: '{primary}',
  plot: () => ({{
    checked: () => '{name.replace("_", " ").capitalize()}',
    still: 'the applicability of the method and its stated limits',
    limit: {{ none: 'The calculation supplies no acceptance criterion.' }},
    sweep: {{ none: 'The examples define no design sweep.' }},
  }}),
}};
""",
    }


def publish(files, root, dry):
    """Preflight the whole batch, then create exclusively. Never replace a file."""
    pending = {}
    for rel, content in files.items():
        path = root / rel
        data = (content.rstrip() + "\n").encode("utf8")
        require(not any(p.is_symlink() for p in (path, *path.parents)), f"symlink in {path}")
        if path.exists():
            require(path.is_file() and path.read_bytes() == data, f"refusing to overwrite {path}")
        else:
            pending[path] = data
    created = []
    try:
        for path, data in pending.items():
            print("would create" if dry else "creating", path.relative_to(root))
            if not dry:
                path.parent.mkdir(exist_ok=True, parents=True)
                with path.open("xb") as stream:
                    created.append(path)
                    stream.write(data)
    except OSError:
        for path in created:
            path.unlink()
        raise
    print(f"{len(files)} files checked, {len(pending)} new. Shared catalogue unchanged.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog="Example:\n  " + EXAMPLE,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("spec", type=Path, help="YAML tool specification")
    parser.add_argument("--digitalmodel", type=Path, required=True, help="clean local checkout of origin/main")
    parser.add_argument("--out", type=Path, default=ROOT, help="output tree (default: this repository)")
    parser.add_argument("--dry", action="store_true", help="compute and verify all files without writing")
    args = parser.parse_args()
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(ROOT / "scripts/mcp-parity"))
    import generate as parity
    try:
        spec = read_spec(args.spec)
        files = build(spec, args.digitalmodel.resolve(strict=True), parity)
        publish(files, args.out.absolute(), args.dry)
    except subprocess.CalledProcessError as exc:
        parser.error(exc.stderr.strip() or str(exc))
    except Exception as exc:
        parser.error(f"{type(exc).__name__}: {exc}")


if __name__ == "__main__":
    main()
