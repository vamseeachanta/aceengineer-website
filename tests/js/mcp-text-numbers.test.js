'use strict';

// A client that sends every number as text ("7850" for 7850) gets the same checked answer as one that sends
// numbers (31 Dec 2026 user test: 37 of 41 refusals came only from this). coerce.js reads the text where the
// schema expects only a number, true/false, list or object; everything else is refused as before.
const { server, TOOLS, golden, toolNamed } = require('./mcp-tools/_helpers');
const { readTextValues } = require('../../mcp-server/coerce');
const { calculate, MAX_BODY_BYTES } = require('../../mcp-server/server');

const s = server({ callsPerMinute: 1e9 });
const call = (name, args) => s.call(name, args);
const reply = result => JSON.stringify({ isError: result.isError, content: result.content, structuredContent: result.structuredContent });
const META = 'com.aceengineer/text_read_as_values';

const typesOf = schema => (!schema ? [] : schema.enum ? [...new Set(schema.enum.map(v => typeof v))]
  : Array.isArray(schema.type) ? schema.type : [schema.type]);
const takesNumber = schema => typesOf(schema).some(t => t === 'number' || t === 'integer');

/** Every number that sits where the schema expects a number, sent as the text JSON would write it. */
function numbersAsText(schema, value) {
  if (typeof value === 'number') return takesNumber(schema) ? JSON.stringify(value) : value;
  if (Array.isArray(value)) return value.map(item => numbersAsText(schema && schema.items, item));
  if (value && typeof value === 'object') {
    const props = (schema && schema.properties) || {};
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, Object.hasOwn(props, k) ? numbersAsText(props[k], v) : v]));
  }
  return value;
}

const containsText = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
const CASES = golden.cases.map(c => [c.tool, c.label, c.arguments]);

// Standing parity test (review of PR #925): every number anywhere in a golden case, whatever its schema says,
// sent as text, padded with spaces and tabs, and every list or object field sent as JSON text. A tool whose schema
// leaves a numeric field untyped fails here. write_report's results are excluded on purpose: a result is passed
// back exactly as returned and is checked against its input_hash, so it is never converted (README, Inputs).
const UNCHANGED = { write_report: ['results'] };
// A number is left as it is only where the schema says the field takes text (a refusal case such as find_tool's
// "a job that is not text"); everywhere else, including inside an untyped object, it is sent as text.
const takesTextField = schema => !!schema && typesOf(schema).includes('string');
function everyNumber(value, asText, schema) {
  if (typeof value === 'number') return takesTextField(schema) ? value : asText(value);
  if (Array.isArray(value)) return value.map(item => everyNumber(item, asText, schema && schema.items));
  if (value && typeof value === 'object') {
    const props = (schema && schema.properties) || {};
    const extra = schema && typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, everyNumber(v, asText, Object.hasOwn(props, k) ? props[k] : extra)]));
  }
  return value;
}
function variant(tool, args, change) {
  const keep = UNCHANGED[tool] || [];
  const props = toolNamed(tool).inputSchema.properties || {};
  return Object.fromEntries(Object.entries(args).map(([k, v]) => [k, keep.includes(k) ? v : change(v, props[k])]));
}
const VARIANTS = {
  'every number as text': (v, schema) => everyNumber(v, n => JSON.stringify(n), schema),
  'every number as padded text': (v, schema) => everyNumber(v, n => ` \t${JSON.stringify(n)}\t `, schema),
  'every list or object as JSON text': (v, schema) => (v !== null && typeof v === 'object' && !takesTextField(schema) ? JSON.stringify(v) : v),
};
const PARITY = CASES.flatMap(([tool, label, args]) => Object.entries(VARIANTS)
  .map(([name, change]) => [tool, `${label} (${name})`, args, variant(tool, args, change)]));

describe('standing parity: every golden case gives the same reply with its numbers, lists and objects sent as text', () => {
  test.each(PARITY)('%s: %s', (tool, _label, args, asText) => {
    const real = call(tool, args);
    const text = call(tool, asText);
    expect(reply(text)).toBe(reply(real));
    if (!text.isError && containsText(asText, args)) {
      expect(text._meta[META].length).toBeGreaterThan(0);
      expect(real._meta && real._meta[META]).toBeUndefined();
    }
  });

  test('the cases cover every tool, and most send at least one number as text', () => {
    expect(new Set(CASES.map(([tool]) => tool))).toEqual(new Set(TOOLS.map(t => t.name)));
    const changed = CASES.filter(([tool, , args]) => containsText(variant(tool, args, VARIANTS['every number as text']), args));
    expect(changed.length).toBeGreaterThan(CASES.length * 0.9);
  });

  test('asset_class_value_anchor reads numbers as text inside inputs and scenario overrides', () => {
    const tool = toolNamed('asset_class_value_anchor');
    const args = JSON.parse(JSON.stringify(tool.example));
    args.scenarios[1].overrides = { ...(args.scenarios[1].overrides || {}), [Object.keys(args.inputs)[0]]: Object.values(args.inputs)[0] };
    const real = call(tool.name, args);
    const text = call(tool.name, everyNumber(args, n => String(n), tool.inputSchema));
    expect(real.isError).toBe(false);
    expect(reply(text)).toBe(reply(real));
    expect(text._meta[META]).toEqual(expect.arrayContaining([`inputs.${Object.keys(args.inputs)[0]}`, `scenarios.1.overrides.${Object.keys(args.inputs)[0]}`]));
  });
});

// Catalogue rule (review of PR #925): coerce.js and validate.js can only see what the schema types. An object
// field must declare the type of its fields, through properties or an additionalProperties schema.
function untypedObjects(schema, where, found) {
  if (!schema || typeof schema !== 'object') return found;
  for (const branch of schema.anyOf || schema.oneOf || []) untypedObjects(branch, where, found);
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes('object')) {
    const props = Object.entries(schema.properties || {});
    const extra = schema.additionalProperties;
    const typed = s => s && typeof s === 'object' && (s.type !== undefined || s.enum || s.const !== undefined || s.anyOf || s.oneOf);
    if (!props.length && !typed(extra)) found.push(where || '(arguments)');
    for (const [key, sub] of props) {
      if (!typed(sub)) found.push(`${where ? `${where}.` : ''}${key}`);
      untypedObjects(sub, `${where ? `${where}.` : ''}${key}`, found);
    }
    if (typed(extra)) untypedObjects(extra, `${where ? `${where}.` : ''}*`, found);
  }
  if (types.includes('array')) untypedObjects(schema.items, `${where}[]`, found);
  return found;
}

// The only open objects allowed: a result passed back to write_report unchanged, checked by its input_hash.
const OPEN_ON_PURPOSE = { write_report: ['results[].inputs', 'results[].result'] };

describe('catalogue: every object field in a tool schema declares the type of its fields', () => {
  test.each(TOOLS.map(t => [t.name]))('%s', name => {
    const allowed = OPEN_ON_PURPOSE[name] || [];
    expect(untypedObjects(toolNamed(name).inputSchema, '', []).filter(where => !allowed.includes(where))).toEqual([]);
  });
  test('the check finds an untyped object and an untyped field', () => {
    expect(untypedObjects({ type: 'object', properties: { a: { type: 'object' }, b: {}, c: { type: 'object', additionalProperties: { type: 'number' } } } }, '', []))
      .toEqual(['a', 'b']);
  });
});

describe('plain numbers written as text', () => {
  const tool = toolNamed('seabed_pressure');
  const base = tool.example;
  const result = density => call(tool.name, { ...base, density_kg_m3: density });

  test.each([['1025'], [' 1025 '], ['\t1025\n'], ['+1025'], ['1025.0'], ['1.025e3'], ['1.025E+3'], ['10250e-1']])(
    '%j is read as 1025', text => {
      const got = result(text);
      expect(got.isError).toBe(false);
      expect(got.structuredContent).toEqual(result(1025).structuredContent);
      expect(got._meta[META]).toEqual(['density_kg_m3']);
    });

  test('.5 and 5. are plain numbers', () => {
    expect(readTextValues({ type: 'object', properties: { x: { type: 'number' } } }, { x: '.5' }).args.x).toBe(0.5);
    expect(readTextValues({ type: 'object', properties: { x: { type: 'number' } } }, { x: '5.' }).args.x).toBe(5);
    expect(Object.is(readTextValues({ type: 'object', properties: { x: { type: 'number' } } }, { x: '-0' }).args.x, -0)).toBe(true);
  });

  test.each([
    ['10 inch'], ['1025 kg/m3'], ['1,025'], ['1 025'], ['1_025'], ['NaN'], ['Infinity'], ['-Infinity'], ['0x401'], ['0b1'],
    [''], ['   '], ['1e'], ['e3'], ['1.2.3'], ['--1'], ['+-1'], ['.'], ['١٠٢٥'], ['1025\u00a0'], ['½'], ['[1025]'], ['true'], ['null'],
  ])('%j stays text and is refused with the field and the form expected', text => {
    const got = result(text);
    expect(got.isError).toBe(true);
    expect(got.content[0].text).toMatch(/^Input refused\. density_kg_m3: must be a number, for example 1025; received the text /);
    expect(got.content[0].text).toContain('Enter a number greater than 0 and at most 5000 kg/m3.');
  });

  test('a range check runs after the conversion and is as strict as for a number', () => {
    const text = call(tool.name, { ...base, density_kg_m3: '6000' });
    const real = call(tool.name, { ...base, density_kg_m3: 6000 });
    expect(text.isError).toBe(true);
    expect(text.content[0].text).toBe(real.content[0].text);
    expect(text.content[0].text).toMatch(/density_kg_m3: must be at most 5000 kg\/m3, received 6000 kg\/m3/);
  });

  test('a number too large to represent is refused like the same JSON number', () => {
    const text = call(tool.name, { ...base, density_kg_m3: '1e400' });
    expect(text.isError).toBe(true);
    expect(text.content[0].text).toMatch(/density_kg_m3: must be a finite number/);
  });

  test('a whole-number field refuses 7.5 as text exactly as the number 7.5', () => {
    const schema = { type: 'object', properties: { n: { type: 'integer', minimum: 1 } } };
    expect(readTextValues(schema, { n: '7.5' }).args.n).toBe(7.5);
    const intTool = TOOLS.find(t => Object.values(t.inputSchema.properties).some(p => p.type === 'integer'));
    const [key] = Object.entries(intTool.inputSchema.properties).find(([, p]) => p.type === 'integer');
    const text = call(intTool.name, { ...intTool.example, [key]: '7.5' });
    const real = call(intTool.name, { ...intTool.example, [key]: 7.5 });
    expect(text.isError).toBe(true);
    expect(text.content[0].text).toBe(real.content[0].text);
  });

  test('a number enum takes its value as text', () => {
    const got = call('microgrid_load_step_screen', { ...toolNamed('microgrid_load_step_screen').example, nominal_frequency_hz: '60' });
    const real = call('microgrid_load_step_screen', { ...toolNamed('microgrid_load_step_screen').example, nominal_frequency_hz: 60 });
    expect(reply(got)).toBe(reply(real));
  });
});

describe('true/false, lists and objects written as text', () => {
  const schema = {
    type: 'object',
    properties: {
      on: { type: 'boolean' },
      xs: { type: 'array', items: { type: 'number' } },
      o: { type: 'object', properties: { a: { type: 'number' }, t: { type: 'string' } } },
      label: { type: 'string' },
    },
  };

  test('only "true" and "false" become true/false, and only where a boolean is expected', () => {
    expect(readTextValues(schema, { on: 'true' }).args.on).toBe(true);
    expect(readTextValues(schema, { on: ' false ' }).args.on).toBe(false);
    for (const text of ['True', 'yes', '1', '0', 'on', '']) expect(readTextValues(schema, { on: text }).args.on).toBe(text);
    expect(readTextValues(schema, { label: 'true' }).args.label).toBe('true');
  });

  test('a boolean tool field accepts "true" with the same result', () => {
    const tool = toolNamed('mudmat_vhm_capacity');
    for (const flag of [true, false]) {
      expect(reply(call(tool.name, { ...tool.example, skirt_side_resistance: String(flag) })))
        .toBe(reply(call(tool.name, { ...tool.example, skirt_side_resistance: flag })));
    }
    const refused = call(tool.name, { ...tool.example, skirt_side_resistance: 'yes' });
    expect(refused.content[0].text).toMatch(/skirt_side_resistance: must be a boolean(, for example (true|false))?; received the text "yes"\. Enter true or false\./);
  });

  test('a list or object as JSON text is parsed once, numbers inside it are read, and the field is listed once', () => {
    const got = readTextValues(schema, { xs: '[1, "2", 3.5]', o: '{"a": "4", "t": "5"}' });
    expect(got.args).toEqual({ xs: [1, 2, 3.5], o: { a: 4, t: '5' } });
    expect(got.read).toEqual(['o', 'xs']);
  });

  test('a text inside parsed text is not parsed again, and bad or oversized JSON text stays text', () => {
    const nested = { type: 'object', properties: { xs: { type: 'array', items: { type: 'array', items: { type: 'number' } } } } };
    expect(readTextValues(nested, { xs: '["[1]"]' }).args.xs).toEqual(['[1]']);
    for (const text of ['[1, 2', '{a: 1}', '[1,]', 'null', '1, 2']) expect(readTextValues(schema, { xs: text }).args.xs).toBe(text);
    const big = `[${'1,'.repeat(MAX_BODY_BYTES / 2)}1]`;
    expect(readTextValues(schema, { xs: big }).args.xs).toBe(big);
    const deep = `${'['.repeat(12)}1${']'.repeat(12)}`;
    expect(readTextValues(schema, { xs: deep }).args.xs).toBe(deep);
  });

  test('a list tool field accepts the list as text with the same result', () => {
    const tool = toolNamed('weather_window');
    const asText = { ...tool.example, hs_series_m: JSON.stringify(tool.example.hs_series_m) };
    const got = call(tool.name, asText);
    expect(reply(got)).toBe(reply(call(tool.name, tool.example)));
    expect(got._meta[META]).toEqual(['hs_series_m']);
  });

  test('anyOf and oneOf: converted only when no branch takes text', () => {
    const either = { type: 'object', properties: {
      n: { anyOf: [{ type: 'number' }, { type: 'null' }] },
      s: { oneOf: [{ type: 'number' }, { type: 'string' }] },
      e: { anyOf: [{ type: 'number' }, { enum: ['auto'] }] },
      l: { anyOf: [{ type: 'array', items: { type: 'number' } }, { type: 'number' }] },
    } };
    const got = readTextValues(either, { n: '3', s: '3', e: '3', l: ['4', '5'] }).args;
    expect(got).toEqual({ n: 3, s: '3', e: 3, l: [4, 5] });
    expect(readTextValues(either, { e: 'auto' }).args.e).toBe('auto');
    expect(readTextValues(either, { l: '[6]' }).args.l).toEqual([6]);
  });

  test('a type list without string converts, a type list with string does not', () => {
    const schemaWithNull = { type: 'object', properties: { a: { type: ['number', 'null'] }, b: { type: ['number', 'string'] } } };
    expect(readTextValues(schemaWithNull, { a: '2', b: '2' }).args).toEqual({ a: 2, b: '2' });
  });

  test('an open object of numbers (additionalProperties schema) is read; an untyped open object is not', () => {
    const open = { type: 'object', properties: { m: { type: 'object', additionalProperties: { type: 'number' } }, u: { type: 'object' } } };
    expect(readTextValues(open, { m: { k: '2' }, u: { k: '2' } }).args).toEqual({ m: { k: 2 }, u: { k: '2' } });
  });

  test('the arguments object is never changed in place', () => {
    const given = { xs: ['1'], o: { a: '2' } };
    const copy = JSON.parse(JSON.stringify(given));
    readTextValues(schema, given);
    expect(given).toEqual(copy);
    const untouched = { label: 'x', xs: [1] };
    expect(readTextValues(schema, untouched).args).toBe(untouched);
  });
});

describe('review points of PR #925', () => {
  test('a long text sent for a number is described once by its length (point 2)', () => {
    const tool = toolNamed('thermal_growth');
    const key = 'temperature_change_c';
    const got = call(tool.name, { ...tool.example, [key]: 'x'.repeat(10000) });
    expect(got.isError).toBe(true);
    expect(got.content[0].text).toContain(`${key}: must be a number`);
    expect(got.content[0].text).toContain('; received a text of 10000 characters.');
    expect(got.content[0].text).not.toContain('the text a text');
  });

  test('a short text keeps "received the text" (point 2)', () => {
    const tool = toolNamed('thermal_growth');
    expect(call(tool.name, { ...tool.example, temperature_change_c: 'hot' }).content[0].text).toContain('; received the text "hot".');
  });

  test('results passed back to write_report are not converted, and the README says so (point 3)', () => {
    const c = golden.cases.find(x => x.tool === 'write_report' && x.outcome && Array.isArray(x.arguments.results));
    const args = JSON.parse(JSON.stringify(c.arguments));
    const original = JSON.stringify(args.results);
    args.results = everyNumber(args.results, n => JSON.stringify(n), toolNamed('write_report').inputSchema.properties.results);
    expect(JSON.stringify(args.results)).not.toBe(original);
    const got = call('write_report', args);
    expect(got.isError).toBe(true);
    expect(got.content[0].text).toMatch(/input_hash does not match/);
    const readme = require('fs').readFileSync(require('path').join(__dirname, '../../mcp-server/README.md'), 'utf8');
    expect(readme).toMatch(/Results passed back to `write_report` are not converted/);
  });

  test('JSON text in a field gets only the nesting depth left at that field (point 4)', () => {
    const schema = { type: 'object', properties: { o: { type: 'object', properties: { xs: { type: 'array' } } } } };
    const nest = n => `${'['.repeat(n)}1${']'.repeat(n)}`;
    // arguments at 10, o at 9, xs at 8: a list nested 8 deep fits, 9 deep does not.
    expect(readTextValues(schema, { o: { xs: nest(8) } }, { maxDepth: 10 }).read).toEqual(['o.xs']);
    expect(readTextValues(schema, { o: { xs: nest(9) } }, { maxDepth: 10 }).args.o.xs).toBe(nest(9));
  });

  test('through the server, JSON text is parsed exactly when the same value as JSON passes the depth check (point 4)', () => {
    const tool = toolNamed('weather_window');
    const nested = n => JSON.parse(`${'['.repeat(n)}1${']'.repeat(n)}`);
    const passesDepth = n => !s.post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool.name, arguments: { ...tool.example, hs_series_m: nested(n) } } }).json.error;
    const parsed = n => !call(tool.name, { ...tool.example, hs_series_m: JSON.stringify(nested(n)) }).content[0].text.includes('received the text');
    const limit = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(passesDepth).pop();
    expect(limit).toBeGreaterThan(1);
    expect(parsed(limit)).toBe(true);
    expect(parsed(limit + 1)).toBe(false);
  });
});

describe('a text field that looks like a number stays text', () => {
  test('an item id such as "2026" is echoed as text', () => {
    const tool = toolNamed('weight_budget');
    const args = JSON.parse(JSON.stringify(tool.example));
    args.items[0].id = '2026';
    const got = call(tool.name, args);
    expect(got.isError).toBe(false);
    expect(got.structuredContent.inputs.items[0].id).toBe('2026');
    expect(got._meta && got._meta[META]).toBeUndefined();
  });

  test('a code made of digits and a free-text name with a year stay text', () => {
    expect(readTextValues(toolNamed('bsee_production_lookup').inputSchema, { lookup_by: 'field', code: '1234' }).args.code).toBe('1234');
    const report = toolNamed('write_report').inputSchema;
    const titleKey = Object.keys(report.properties).find(k => typesOf(report.properties[k]).includes('string'));
    expect(readTextValues(report, { [titleKey]: '2026' }).args[titleKey]).toBe('2026');
  });

  test('a number given to a text field is still refused', () => {
    const got = call('find_tool', { job: 7 });
    expect(got.isError).toBe(true);
    expect(got.content[0].text).toMatch(/^Input refused\. job: must be string, received 7\./);
  });
});

describe('the note in _meta and the forwarded path', () => {
  test('calculate puts the converted paths in result _meta and nowhere in the envelope', () => {
    const answer = calculate({ name: 'seabed_pressure', arguments: { ...toolNamed('seabed_pressure').example, height_m: '50' } }, {});
    expect(answer.result._meta[META]).toEqual(['height_m']);
    expect(JSON.stringify(answer.result.structuredContent)).not.toContain('text_read_as_values');
  });
});

describe('speed', () => {
  test('reading text values takes well under 1 ms per call over every golden case', () => {
    const inputs = CASES.map(([tool, , args]) => [toolNamed(tool).inputSchema, numbersAsText(toolNamed(tool).inputSchema, args)]);
    for (const [schema, args] of inputs) readTextValues(schema, args); // warm up
    const rounds = 5;
    const started = process.hrtime.bigint();
    for (let r = 0; r < rounds; r += 1) for (const [schema, args] of inputs) readTextValues(schema, args);
    const perCallMs = Number(process.hrtime.bigint() - started) / 1e6 / (rounds * inputs.length);
    expect(perCallMs).toBeLessThan(1);
  });
});
