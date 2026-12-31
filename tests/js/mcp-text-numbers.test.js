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

describe('every golden case gives the same reply with its numbers sent as text', () => {
  test.each(CASES)('%s: %s', (tool, _label, args) => {
    const schema = toolNamed(tool).inputSchema;
    const asText = numbersAsText(schema, args);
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
    const changed = CASES.filter(([tool, , args]) => containsText(numbersAsText(toolNamed(tool).inputSchema, args), args));
    expect(changed.length).toBeGreaterThan(CASES.length * 0.9);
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
