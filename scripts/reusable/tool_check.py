#!/usr/bin/env python3
"""Check one registered Deckhand tool offline against its published contract and references."""

import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
if not __package__:
    sys.path.insert(0, str(ROOT))
from scripts.reusable import tool_test_builder as validate

# Run the real handler in one process. Reuse the live check's comparison rules,
# discovery's schema expansion and the parity suite's input-dependent tolerances.
# Only data crosses stdin. The tool name is never interpreted as source code.
PROBE = r"""
'use strict';
const fs = require('node:fs');
const same = require('node:util').isDeepStrictEqual;
const {createHandler, TOOLS} = require('./mcp-server/server');
const {discover, fields} = require('./tests/mcp-acceptance/discovery');
const {checkCase} = require('./scripts/mcp-live-check');
const {runParity, pattern} = require('./tests/parity/compare');
const {residualTolerances} = require('./scripts/mcp-parity/tolerances');
const {name, examples} = JSON.parse(fs.readFileSync(0, 'utf8'));
const tool = TOOLS.find(t => t.name === name);
const rows = [];
function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}
function check(point, run) {
  try {
    const detail = run();
    rows.push(detail.skip ? [point, null, detail.skip] : [point, true, detail]);
  } catch (error) {
    rows.push([point, false, error.message]);
  }
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'), (key, value) => {
    requireThat(typeof value !== 'number' || Number.isFinite(value), file + ' nonfinite ' + key);
    return value;
  });
}
function read(dir) {
  const file = dir + '/' + name + '.json';
  const data = readJson(file);
  requireThat(data.tool === name, file + ' names a different tool');
  return data;
}
// Every path inside a result, for example a, a.b, a.b[0] and a.b[0].c.
function* paths(value, prefix = '') {
  if (value === null || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    const p = Array.isArray(value) ? prefix + '[' + key + ']' : (prefix ? prefix + '.' : '') + key;
    yield [p, item];
    yield* paths(item, p);
  }
}
let references;
function golden() {
  if (references) return references;
  const data = read('tests/js/fixtures/mcp-golden');
  requireThat(data.review_basis?.trim(), 'missing golden review basis');
  for (const c of data.cases) {
    requireThat(c.label && c.arguments && (!!c.refused !== !!c.outcome), 'invalid golden case');
  }
  references = data.cases;
  return references;
}

function inspect() {
  requireThat(tool, 'unknown Deckhand tool ' + name);
  const handle = createHandler({env: {}, callsPerMinute: 1000000});
  function call(args, overflow = false) {
    let body = JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call', params:{name, arguments:args}});
    if (overflow) body = body.replace('"__overflow__"', '1e400');
    const start = performance.now();
    const reply = handle({method:'POST', headers:{'content-type':'application/json'}, body});
    const ms = performance.now() - start;
    const {result, error} = JSON.parse(reply.body);
    requireThat(result, error?.message || 'no tools/call result');
    if (!result.isError) {
      requireThat(result.structuredContent?.tool === name && same(result.structuredContent.inputs, JSON.parse(body).params.arguments),
                  'reply does not echo the tool and inputs');
      requireThat(result.isError === false && result.structuredContent &&
        same(JSON.parse(result.content[0].text), result.structuredContent), 'answer copies differ');
    }
    return {result, ms, bytes:Buffer.byteLength(reply.body)};
  }
  function accepted(args) {
    const response = call(args);
    requireThat(!response.result.isError, response.result.content[0].text);
    return response;
  }
  const listed = discover(createHandler, false).tools.find(t => t.name === name);
  requireThat(listed, 'missing from tools/list');
  const schema = fields(listed.inputSchema, {includeLabels:true});
  const baseline = () => JSON.parse(fs.readFileSync('tests/js/fixtures/mcp-discovery/' + name + '.json', 'utf8'));
  const specs = './tests/js/mcp-tools/' + name + '.js';
  const cases = () => fs.existsSync(specs) ? require(specs) : {};

  check('Schema and units', () => {
    const actual = fields(listed.inputSchema);
    const expected = baseline().fields;
    for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      requireThat(same(actual[key], expected[key]), key + ' differs from discovery baseline: ' + JSON.stringify(actual[key]));
      const field = actual[key];
      if ([field.type].flat().some(t => t === 'number' || t === 'integer')) {
        const parent = key.replace(/(\[\])+$/, '');
        const identifier = /[._]year$|\.(block|first_row)$/.test(parent);
        requireThat(identifier || (field.unit || actual[parent]?.unit)?.trim(), key + ' lacks a unit');
      }
    }
    const slips = cases().unitSlips || [];
    for (const [change, field, verdict] of slips) {
      const answer = accepted({...tool.example, ...change}).result.structuredContent;
      // Same rule as tests/js/mcp-unit-check.test.js: a workflow warns in its steps.
      const warning = (answer.steps ? answer.steps.flatMap(step => step.warnings) : answer.warnings)[0];
      requireThat(warning?.startsWith('Check the unit') && warning.includes(field), field + ' missing unit warning');
      if (verdict) {
        const {pass} = tool.verdicts.find(v => v.field === verdict);
        requireThat(answer.result[verdict] === (typeof pass === 'string' ? 'CHECK_UNITS' : null),
                    verdict + ' must be withheld');
      }
    }
    return (Object.keys(actual).length - 1) + ' schema entries, ' + slips.length + ' unit slips';
  });

  check('Field descriptions', () => {
    const validator = fields(tool.inputSchema, {includeLabels:true});
    for (const [key, field] of Object.entries(schema)) {
      requireThat(same(field, validator[key]), key + ' differs from validator');
      // Discovery permits bare choices, containers and identifiers. Units are checked above.
      if (field.label) requireThat(field.label.trim(), key + ' blank description');
    }
    requireThat(same(schema, validator), 'validator field missing from tools/list');
    const {guidance} = baseline();
    requireThat(guidance.length && listed.description?.trim(), 'missing guidance or tool description');
    for (const phrase of guidance) {
      requireThat(phrase.trim() && JSON.stringify(listed).toLowerCase().includes(phrase.toLowerCase()),
                  'missing guidance: ' + phrase);
    }
    return 'validator labels and ' + guidance.length + ' guidance phrases';
  });

  function replay(c) {
    const {result} = call(c.arguments);
    const diffs = checkCase(result, {...c, tool:name});
    requireThat(!diffs.length, c.label + ': ' + diffs.join(', '));
  }
  check('Refusals', () => {
    const refused = golden().filter(c => c.refused);
    // Same rule as tests/js/mcp-server.test.js: weather_window refuses only on schema checks.
    requireThat(refused.length || name === 'weather_window', 'need at least one golden refusal');
    refused.forEach(replay);
    const {badInputs: bad = [], overflowFields = []} = cases();
    // Older tools have shared refusal tests. Later tools supply their own cases.
    if (!fs.existsSync(specs)) {
      const {BASE_TOOLS} = require('./tests/mcp-acceptance/list-limit');
      // pipeline_wall_check also has its bad inputs in mcp-server.test.js.
      requireThat(BASE_TOOLS.includes(name) || name === 'pipeline_wall_check', 'missing ' + specs);
    } else {
      requireThat(bad.length, 'empty badInputs in ' + specs);
    }
    for (const key of overflowFields) {
      const {result} = call({...tool.example, [key]:'__overflow__'}, true);
      requireThat(result.isError && result.content[0].text.includes(key + ': must be a finite number'),
                  key + ' must refuse numeric overflow');
    }
    const required = tool.inputSchema.required || [];
    const probes = required.map(key => ['missing ' + key, a => { delete a[key]; }, /field required/]);
    probes.push(['unknown field', a => { a.__unexpected_field = true; }, /unknown field/]);
    for (const [label, mutate, pattern] of [...bad, ...probes]) {
      const args = structuredClone(tool.example);
      mutate(args);
      const {result} = call(args);
      const text = result.content[0].text;
      requireThat(result.isError === true && text.startsWith('Input refused. ') && pattern.test(text),
                  label + ' expected refusal matching ' + pattern);
    }
    return refused.length + ' golden, ' + bad.length + ' bad inputs, '
        + (probes.length + overflowFields.length) + ' schema probes';
  });

  check('Page examples', () => {
    requireThat(examples.length, 'missing or invalid page examples');
    const good = golden().filter(c => c.outcome);
    for (const [i, example] of examples.entries()) {
      const label = 'example ' + (i + 1);
      const ref = i === 0 ? good[0] : good.find(c => same(c.arguments, example.args));
      requireThat(ref && same(example.args, ref.arguments), label + ' arguments differ from golden case');
      requireThat(same(example.result, ref.outcome.result), label + ' result differs from golden case');
      requireThat(same(example.warnings, ref.outcome.warnings), label + ' warnings differ from golden case');
      replay(ref);
    }
    return examples.length + ' replayed against golden results and warnings';
  });
  check('Golden cases', () => {
    const good = golden().filter(c => c.outcome);
    requireThat(good.length >= 2, 'need at least two successful golden cases');
    good.forEach(replay);
    return good.length + ' results, warnings and references';
  });
  const engine = tool.portedPackage || 'digitalmodel';
  check((engine === 'digitalmodel' ? 'Digitalmodel' : engine) + ' parity', () => {
    const fixtures = 'tests/parity/mcp-parity';
    const definitions = 'scripts/mcp-parity/cases';
    let entry, inputs, source;
    if (engine === 'digitalmodel') {
      // Only an explicit whole-tool exclusion can replace parity. A compared tool
      // may also have a not_compared note about individual outputs.
      if (!fs.existsSync(definitions + '/' + name + '.json')) {
        const record = fs.existsSync(fixtures + '/' + name + '.json')
          ? read(fixtures) : readJson(fixtures + '/_fixture.json');
        const reason = record.tool ? record.not_compared : record.not_compared[name];
        if (!record.cases && !record.digitalmodel && reason?.trim()) return {skip:reason};
      }
      entry = read(fixtures);
      inputs = read(definitions);
      source = entry.digitalmodel;
    } else {
      const fixture = readJson(fixtures + '-' + engine + '.json');
      source = fixture[engine];
      entry = fixture.tools[name];
      inputs = readJson(definitions + '-' + engine + '.json').tools[name];
      requireThat(entry && inputs, 'missing parity cases for ' + name);
    }
    requireThat(source?.commit_is_origin_main === true && /^[0-9a-f]{40}$/.test(source.commit),
                'missing ' + engine + ' main commit');
    requireThat(entry.ported_from.length && same(entry.ported_from, inputs.ported_from)
                && entry.ported_from.every(f => tool.portedFrom.includes(f)),
                'ported functions differ from code');
    requireThat(entry.cases.length >= 4 && same(entry.cases.map(c => c.arguments),
                inputs.cases.map(c => c.arguments)),
                'need four or more matching parity inputs');
    requireThat(same(entry.outputs, inputs.outputs), 'output tolerances differ from case definitions');

    requireThat(Object.keys(entry.outputs).length && Object.values(entry.outputs).every(o => o.basis?.trim()),
                'missing parity outputs or tolerance basis');
    const run = runParity({tools:{[name]:entry}, known_drift:{}});
    requireThat(!run.refused.length, 'refused ' + run.refused[0]?.label);
    // Use reviewed results and reference cases, independently of the live reply.
    // Each case needs every unconditional output. Input names distinguish e.g.
    // a pipe_burst design check from a pressure calculation without a verdict.
    const good = golden().filter(g => g.outcome);
    const names = a => Object.keys(a).sort();
    const has = (g, o) => Object.hasOwn(g.outcome.result, o);
    const top = Object.keys(entry.outputs).filter(o => !/[.[]/.test(o));
    const always = top.filter(o => good.every(g => has(g, o)));
    const verdicts = (tool.verdicts || []).map(v => v.field).filter(o => top.includes(o));
    // Some verdicts apply only when a calculation ran. For example, an early
    // escalation can skip the long_riser block despite identical input names.
    // Identify fields present exactly alongside a verdict in the golden cases.
    const companions = new Map();
    for (const v of verdicts) {
      const sample = good.find(g => has(g, v));
      requireThat(sample, 'no golden result includes ' + v);
      companions.set(v, Object.keys(sample.outcome.result).filter(o =>
        o !== v && good.every(g => has(g, o) === has(g, v))));
    }
    const covered = new Set();
    for (const c of entry.cases) {
      const node = call(c.arguments).result.structuredContent.result;
      const targets = Object.entries(residualTolerances(name, c.arguments)).filter(([, t]) => 'target' in t);
      const expected = new Set([...Object.keys(c.expected), ...targets.map(([field]) => field)]);
      const given = new Set([...expected].map(e => e.split(/[.[]/)[0]));
      always.forEach(o => requireThat(given.has(o), c.label + ' lacks expected ' + o));
      const peers = good.filter(g => same(names(g.arguments), names(c.arguments)));
      const needed = peers.length && peers.every(g => verdicts.some(v => has(g, v)));
      requireThat(!needed || verdicts.some(v => given.has(v)),
                  c.label + ' lacks an expected verdict (' + verdicts.join(' or ') + ')');
      for (const v of verdicts) {
        const required = always.includes(v) || peers.some(g => same(g.arguments, c.arguments) && has(g, v))
          || companions.get(v).some(o => given.has(o));
        if (required || Object.hasOwn(node, v) || given.has(v)) {
          requireThat(Object.hasOwn(c.expected, v), c.label + ' lacks expected ' + v);
          requireThat(Object.hasOwn(node, v), c.label + ' reply lacks ' + v);
        }
      }
      requireThat(expected.size, c.label + ' compares no value');
      expected.forEach(p => covered.add(pattern(p)));
      for (const [p, value] of paths(node)) {
        // An object output is covered by its own value or by expected values inside it.
        const inside = value !== null && typeof value === 'object'
          && [...expected].some(e => e.startsWith(p + '.') || e.startsWith(p + '['));
        requireThat(!(pattern(p) in entry.outputs) || expected.has(p) || inside,
                    c.label + ' lacks expected ' + p);
      }
    }
    const unused = Object.keys(entry.outputs).filter(p => !covered.has(p));
    requireThat(!unused.length, 'no case expects ' + unused.join(', '));
    for (const r of run.rows) {
      requireThat([r.tol?.abs, r.tol?.rel].every(n => Number.isFinite(n) && n >= 0),
                  'missing or unsafe tolerance for ' + r.path);
      requireThat(!r.diff, r.label + ' ' + r.path + ': ' + r.node + ' differs from ' + r.python);
    }
    return run.rows.length + ' values at ' + source.commit.slice(0, 12);
  });
  let measurement;
  check('Answer', () => {
    requireThat(tool.example, 'missing tool example');
    const warm = accepted(tool.example);
    const samples = Array.from({length:7}, () => accepted(tool.example));
    requireThat(samples.every(s => same(s.result, warm.result)), 'example answers differ on repeat');
    measurement = {bytes:warm.bytes, ms:samples.map(s => s.ms).sort((a,b) => a-b)[3]};
    return 'repeatable tools/call reply';
  });
  // Discovery may publish a unit-only title. Keep the validator's description
  // for matching prompt phrases such as "load step" to step_load_mw.
  for (const [key, field] of Object.entries(tool.inputSchema.properties || {})) {
    if (field.description && schema['$.' + key]) schema['$.' + key].description = field.description;
  }
  return {schema, ports:tool.portedFrom, measurement};
}
try {
  console.log(JSON.stringify({facts:inspect(), rows}));
} catch (error) {
  console.log(JSON.stringify({rows:[['Tool', false, error.message]]}));
}
"""


NUMBER = r"[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?"
LENGTH_UNITS = {"mm", "cm", "m", "km", "in", "ft", "yd"}
COMMON_UNITS = LENGTH_UNITS | {"s", "min", "h", "N", "kN", "MN", "lbf", "kip",
                               "Pa", "kPa", "MPa", "GPa", "bar", "psi", "psia", "ksi"}
UNIT_NAMES = {
    "sec": "s", "secs": "s", "second": "s", "seconds": "s", "minute": "min", "minutes": "min",
    "hr": "h", "hour": "h", "hours": "h", "meter": "m", "meters": "m", "metre": "m", "metres": "m",
    "foot": "ft", "feet": "ft", "inch": "in", "inches": "in", "kips": "kip",
}


def numbers(text):
    """Extract finite decimal quantities from nonempty prose, including signed fractions."""
    tokens = re.findall(NUMBER, validate.text(text).replace("−", "-"))
    return [validate.parse_number(n.replace(",", "")) for n in tokens]


def inputs(value, schema, key="$"):
    """Walk page arguments against discovery fields. Numeric leaves are finite JSON numbers."""
    validate.check(isinstance(schema, dict), "expected discovery fields")
    field = schema.get(validate.text(key), {})
    kind = field.get("type")
    types = kind if isinstance(kind, list) else [kind]
    if isinstance(value, dict) and (not kind or "object" in types):
        validate.check(set(field.get("required", [])) <= value.keys(), f"{key} missing required input")
        for name, item in value.items():
            yield from inputs(item, schema, f"{key}.{validate.text(name)}")
    elif isinstance(value, list) and (not kind or "array" in types):
        validate.check(len(value) >= field.get("minItems", 0), f"{key} missing items")
        for item in value:
            yield from inputs(item, schema, key + "[]")
    elif ("number" in types or "integer" in types or type(value) in (int, float)
          or field.get("unit") or schema.get(re.sub(r"(\[\])+$", "", key), {}).get("unit")):
        yield validate.number(value)
    elif isinstance(value, str):
        # IDs and dates can supply digit groups (e.g. GC478), never floating-point quantities.
        yield from map(int, re.findall(r"\d+", validate.text(value)))
    elif key == "$" or key in schema or value is not None:
        # Opaque nested objects, e.g. a prior report, may contain null metadata.
        raise ValueError(f"{key} invalid input")


def unit_values(value, schema, key="$"):
    """Yield (unit, value) for each numeric argument whose schema field, or its array, has a unit."""
    if isinstance(value, dict):
        for name, item in value.items():
            yield from unit_values(item, schema, f"{key}.{name}")
    elif isinstance(value, list):
        for item in value:
            yield from unit_values(item, schema, key + "[]")
    elif type(value) in (int, float):
        field = schema.get(key) or {}
        unit = field.get("unit") or (schema.get(re.sub(r"(\[\])+$", "", key)) or {}).get("unit")
        if isinstance(unit, str) and unit.strip():
            yield unit.strip(), value


def unique_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate JSON field")
    return obj


def read_page(name):
    page = (ROOT / "docs/mcp/tools" / f"{name}.md").read_text(encoding="utf-8")
    examples = []
    for section in re.split(r"^Prompt:\s*$", page, flags=re.M)[1:]:
        blocks = re.findall(r"^```json\n(.*?)^```$", section, re.M | re.S)
        if len(blocks) != 2:
            raise ValueError("each Prompt needs arguments and result JSON")
        args, result = [json.loads(block, object_pairs_hook=unique_object) for block in blocks]
        if not isinstance(args, dict) or not isinstance(result, dict):
            raise ValueError("arguments and result must be objects")
        json.dumps([args, result], allow_nan=False)
        examples.append(dict(args=args, result=result, warnings=re.findall(r"^Warning: (.+)$", section, re.M)))
    if not examples or page.count("```json") != 2 * len(examples):
        raise ValueError("missing or unmatched examples")
    return page, examples


def check_named_quantity(match, unit, value, args, schema):
    """Check a number/unit regex match, its canonical unit and finite JSON value
    against validated page arguments and discovery fields, both dictionaries.
    """
    validate.check(isinstance(match, re.Match) and isinstance(match.string, str)
                   and match.re.groups == 2, "expected a prompt quantity")
    validate.check(validate.text(unit) == UNIT_NAMES.get(match[2], match[2]), "wrong prompt unit")
    validate.number(value)
    validate.check(isinstance(args, dict) and isinstance(schema, dict), "expected arguments and schema")
    before, after = match.string[:match.start()], match.string[match.end():]
    for key, expected in args.items():
        field = schema.get("$." + validate.text(key), {})
        validate.check(isinstance(field, dict), "expected schema field")
        if field.get("unit") != unit or isinstance(expected, (dict, list)):
            continue
        validate.number(expected)
        labels = [key.removesuffix("_" + unit.lower()).replace("_", " ")]
        if "description" in field:
            description = validate.text(field["description"]).partition("[")[0].strip()
            # Single letters such as x may denote a coordinate as well as a dimension.
            if re.fullmatch(r"[A-Za-z]{2,}(?: [A-Za-z]+)*", description):
                labels.append(description)
        for label in labels:
            phrase = re.escape(label)
            named = (re.search(rf"\b{phrase} (?:of |is )?$", before, re.I)
                     or re.match(rf" (?:of )?{phrase}\b", after, re.I))
            if named and not math.isclose(value, expected):
                raise ValueError(f"prompt gives {value:g} {unit} for {key}, expected {expected:g}")


def arrays(value):
    """Yield each list of JSON numbers inside already validated arguments."""
    if isinstance(value, dict):
        for item in value.values():
            yield from arrays(item)
    elif isinstance(value, list):
        if value and all(type(n) in (int, float) for n in value):
            yield value
        for item in value:
            yield from arrays(item)


def check_order(text, args):
    """An enumerated list, e.g. 'Hs of 1, 1, 2.5 and 3 m', must keep the order of the array holding it."""
    for match in re.finditer(rf"(?<![\w.]){NUMBER}(?:(?:, (?:and )?| and ){NUMBER})+", text):
        listed = numbers(match[0])
        key = sorted(listed)
        same_values = [a for a in arrays(args) if len(a) == len(listed)
                       and all(math.isclose(x, y) for x, y in zip(sorted(a), key))]
        if same_values and not any(all(map(math.isclose, a, listed)) for a in same_values):
            raise ValueError(f"prompt lists {match[0]} in a different order from the inputs")


def check_text(name, page, examples, facts):
    """Check a named Markdown page, its nonempty argument examples and discovery schema and ports."""
    validate.check(re.fullmatch(r"[a-z][a-z0-9_]{0,63}", validate.text(name)), "invalid tool name")
    validate.fields(facts, "schema ports", "measurement")
    validate.check(isinstance(facts["schema"], dict), "expected discovery fields")
    validate.strings(facts["ports"])
    if validate.text(page).splitlines()[0] != f"# `{name}`":
        raise ValueError("wrong tool heading")
    prompts = re.findall(r"^> (.+)$", page, re.M)
    if len(prompts) != len(validate.rows(examples)):
        raise ValueError("need one quoted prompt per example")
    for prompt, example in zip(prompts, examples):
        validate.fields(example, "args", "result warnings")
        args = example["args"]
        validate.check(isinstance(args, dict), "expected argument object")
        text = re.sub(r"\b(?:DNV-RP-\w+|ICP-05)\b", "", prompt).replace("−", "-")
        # A rate can cite an omitted default, e.g. dogleg severity per 30 m.
        for key, field in facts["schema"].items():
            validate.text(key)
            validate.check(isinstance(field, dict), "expected schema field")
            if key[2:] not in args and "default" in field and field.get("unit"):
                rate = f"per {validate.number(field['default'])} {validate.text(field['unit'])}"
                text = re.sub(rf"\b{re.escape(rate)}(?![\w/])", "", text)
        given = numbers(text)
        allowed = list(inputs(args, facts["schema"]))
        for value in given:
            if not any(math.isclose(n, value) for n in allowed):
                raise ValueError(f"prompt gives {value:g} outside the inputs")
        for key, value in args.items():
            if type(value) in (int, float) and not any(math.isclose(n, value) for n in given):
                raise ValueError(f"prompt lacks {key}")
        check_order(text, args)
        # Match the longest unit once, even when it is absent from the schema.
        # Do not mistake the first part of a compound unit for a standalone unit.
        by_unit = {}
        for unit, value in unit_values(args, facts["schema"]):
            by_unit.setdefault(unit, []).append(value)
        units = by_unit.keys() | COMMON_UNITS | UNIT_NAMES.keys()
        symbols = "|".join(map(re.escape, sorted(units, key=len, reverse=True)))
        quantity = rf"(?<![\w.])({NUMBER})(?:\s*|-)({symbols})(?![\w/²³·^]|\.\w| (?:per\b|\w+[²³]))"
        for match in re.finditer(quantity, text):
            value = validate.parse_number(match[1].replace(",", ""))
            unit = UNIT_NAMES.get(match[2], match[2])
            values = by_unit.get(unit, [])
            if unit in LENGTH_UNITS:
                values = values + by_unit.get("length", [])
            if unit == "MPa":  # CPT pages express the kPa profile in MPa.
                values = values + [n / 1000 for n in by_unit.get("kPa", [])]
            if not any(math.isclose(n, value) for n in values):
                raise ValueError(f"prompt gives {value:g} {unit}, not a {unit} input")
            check_named_quantity(match, unit, value, args, facts["schema"])

    # Check explicit input names even when an optional field is omitted from the example.
    intro = page.split("Prompt:", 1)[0]
    lists = re.findall(r"\b(?:supply|optional|enter) ((?:`\w+`(?:,? (?:and |or )?)?)+)", intro, re.I)
    for group in lists:
        for field in re.findall(r"`(\w+)`", group):
            if "$." + field not in facts["schema"]:
                raise ValueError(f"{field} absent from input schema")
    separator = r"(?:, (?:and )?| and )"
    keys = rf"`\w+`(?:{separator}`\w+`)*"
    defaults = rf"{NUMBER}(?:{separator}{NUMBER})*"
    for group, stated in re.findall(rf"({keys})\s+\(?defaults? (?:to )?({defaults})", page):
        fields = re.findall(r"`(\w+)`", group)
        values = numbers(stated)
        if len(fields) != len(values):
            raise ValueError("different counts of fields and defaults")
        for field, value in zip(fields, values):
            rule = facts["schema"].get("$." + field, {})
            if validate.number(rule.get("default", rule.get("statedDefault"))) != value:
                raise ValueError(f"{field} default {value} differs from schema")
    for function in re.findall(r"digitalmodel\s+`([\w.]+)`", page):
        if not any(port == function or port.endswith("." + function)
                   or port.rpartition(".")[0] == "digitalmodel." + function for port in facts["ports"]):
            raise ValueError(f"{function} absent from portedFrom")
    return "heading, prompt values and explicit code references agree"


def audit(name, max_bytes, max_ms):
    page_error = ""
    try:
        page, examples = read_page(name)
    except (OSError, ValueError, RecursionError) as error:
        page, examples = "", []
        page_error = str(error)

    request = json.dumps({"name": name, "examples": examples})
    run = subprocess.run(["node", "-e", PROBE], cwd=ROOT, input=request,
                         text=True, capture_output=True, timeout=50)
    if run.returncode:
        raise ValueError(next((s for s in run.stderr.splitlines() if "Error:" in s), "Node probe failed"))
    report = json.loads(run.stdout)
    rows = report["rows"]
    if "facts" not in report:
        return rows
    facts = report["facts"]
    try:
        if not examples:
            raise ValueError(page_error)
        rows.append(("Page text", True, check_text(name, page, examples, facts)))
    except ValueError as error:
        rows.append(("Page text", False, str(error)))

    sample = facts.get("measurement")
    if not sample:
        rows.extend((point, False, "no repeatable answer") for point in ("Answer size", "Answer speed"))
    else:
        rows.append(("Answer size", sample["bytes"] <= max_bytes, f"{sample['bytes']} bytes, limit {max_bytes}"))
        # Keep the verdict reproducible without printing noisy wall-clock samples.
        fast = sample["ms"] <= max_ms
        rows.append(("Answer speed", fast, f"median of 7 warm calls {'<=' if fast else '>'} {max_ms:g} ms"))
    return rows


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.ArgumentDefaultsHelpFormatter,
        epilog="Example: python3 scripts/reusable/tool_check.py wave_number",
    )
    parser.add_argument("tool", help="registered tool name, e.g. wave_number")
    parser.add_argument("--max-bytes", type=int, default=65536, help="UTF-8 JSON-RPC example reply limit")
    parser.add_argument("--max-ms", type=float, default=100, help="median local handler time limit in ms")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", args.tool):
        parser.error("unsafe tool name, use a lower-case Deckhand identifier")
    if args.max_bytes <= 0 or not math.isfinite(args.max_ms) or args.max_ms <= 0:
        parser.error("size and speed limits must be positive and finite")
    try:
        rows = audit(args.tool, args.max_bytes, args.max_ms)
    except subprocess.TimeoutExpired:
        rows = [("Handler", False, "timed out after 50 seconds")]
    except (OSError, ValueError) as error:
        rows = [("Handler", False, str(error))]

    print(f"| {args.tool} | Status | Evidence |")
    print("|---|---|---|")
    for point, ok, detail in rows:
        message = " ".join(detail.replace(str(ROOT) + "/", "").split()).replace("|", r"\|")
        status = "N/A" if ok is None else "PASS" if ok else "FAIL"
        print(f"| {point} | {status} | {message} |")
    return int(any(ok is False for _, ok, _ in rows))


if __name__ == "__main__":
    sys.exit(main())
