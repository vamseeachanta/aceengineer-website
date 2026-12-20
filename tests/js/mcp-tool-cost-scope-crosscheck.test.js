/**
 * cost_scope_crosscheck: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const fs = require('fs');
const path = require('path');
const { server, toolNamed, ROOT } = require('./mcp-tools/_helpers');

const tool = toolNamed('cost_scope_crosscheck');
const DATA = path.join(ROOT, 'mcp-server', 'data');
const read = name => fs.readFileSync(path.join(DATA, name), 'utf8').replace(/\r\n/g, '\n');
const rowsText = read('cost_scope_crosscheck_rows.json');
const about = JSON.parse(read('cost_scope_crosscheck.json'));
const rows = JSON.parse(rowsText);
const TYPES = tool.inputSchema.properties.development_type.enum;
const ALL = { wells: 4, trees: 4, manifolds: 1, risers: 2, surf_km: 30, umbilical_km: 32, tieback_km: 30, host_tonnes: 25000 };
const envelope = args => {
  const reply = server().call(tool.name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent;
};
const usd = (value, money_year = 2026) => ({ value, currency: 'USD', money_year });
const element = (reply, name) => reply.result.elements.find(e => e.element === name);
const unitWarnings = reply => reply.warnings.filter(w => /^Check the unit/.test(w));

describe('every range keeps its source, year and money year', () => {
  test.each(TYPES)('%s', development_type => {
    const { result } = envelope({ development_type, quantities: ALL });
    for (const e of result.elements.filter(x => x.status === 'range')) {
      expect(e.source_rows).toHaveLength(e.range.n_rows);
      expect(e.range.money_year).toBe(2026);
      expect(e.range.source_years.length).toBeGreaterThan(0);
      expect(e.range.source_money_years).toEqual([...new Set(e.source_rows.map(r => r.money_year))].sort());
      for (const r of e.source_rows) {
        expect([r.id, /^https:\/\//.test(r.source_url), Boolean(r.source_title), Boolean(r.page_reference)]).toEqual([r.id, true, true, true]);
        expect([r.id, Number.isInteger(r.source_year), Number.isInteger(r.money_year)]).toEqual([r.id, true, true]);
        expect(r.retrieved).toMatch(/^\d{4}-\d\d-\d\d$/);
      }
    }
    for (const c of result.quantity_checks.filter(x => x.status === 'range')) {
      expect(c.source_rows).toHaveLength(c.range.n_rows);
      expect(c.range.money_year).toBeNull();
      expect(c.range.rows_without_source_year).toBe(c.source_rows.filter(r => r.source_year === null).length);
      for (const r of c.source_rows) {
        expect([r.id, /^https?:\/\//.test(r.source_url), Boolean(r.source_title), 'source_year' in r, 'money_year' in r]).toEqual([r.id, true, true, true, true]);
      }
    }
  });
});

test('an element without two sources gives its reason and no number', () => {
  const reply = envelope({ quantities: ALL, quotes: { risers: usd(60, 2022), opex_per_boe: { ...usd(14), cost_scope: 'production' } } });
  for (const name of ['manifolds', 'umbilical_km', 'risers', 'project_capex', 'opex_per_boe']) {
    const e = element(reply, name);
    expect(e).toMatchObject({ status: 'no reference range', range: null, scaled_range: null });
    expect(e).not.toHaveProperty('source_rows');
    expect(reply.warnings.join(' ')).toContain(`No reference range for ${name}: ${e.reason}`);
  }
  expect(element(reply, 'risers').quote.position).toBeNull();
});

test('a quote in another currency is not compared', () => {
  const reply = envelope({ quantities: { trees: 4 }, quotes: { trees: { value: 900, currency: 'NOK', money_year: 2025 } } });
  expect(element(reply, 'trees').quote).toMatchObject({ position: null, not_compared: expect.stringMatching(/no exchange rate/) });
  expect(reply.warnings.join(' ')).toContain('The trees quote is not compared');
  expect(unitWarnings(reply)).toEqual([]);
});

test('a quote at the end of the range is within it, and one a millionth beyond is not', () => {
  const { low, high } = element(envelope({ quantities: { trees: 1 } }), 'trees').range;
  const where = value => element(envelope({ quantities: { trees: 1 }, quotes: { trees: usd(value) } }), 'trees').quote.position.span_position;
  expect([low, low * (1 - 1e-10), high, high * (1 + 1e-10)].map(where)).toEqual(Array(4).fill('within span'));
  expect([low * (1 - 1e-6), high * (1 + 1e-6)].map(where)).toEqual(['below span', 'above span']);
});

test('the reply is a comparison without a verdict, cites no standard and carries an empty review block', () => {
  const reply = envelope(tool.example);
  expect(tool.verdicts).toBeUndefined();
  expect(JSON.stringify(reply.result)).not.toMatch(/"(PASS|FAIL)"/);
  expect(reply.method).not.toHaveProperty('edition_basis');
  expect(reply.method.description).toMatch(/not an acceptance/);
  expect(reply.review).toMatchObject({ status: 'provisional', reviewer: null, date: null, decision: null, change: null });
});

describe('units', () => {
  const base = { development_type: 'subsea_tieback', quantities: ALL };
  test.each([
    ['SURF quote in billions', { quotes: { surf_km: usd(0.25) } }, 'quotes.surf_km.value'],
    ['tree quote in thousands', { quotes: { trees: usd(80000) } }, 'quotes.trees.value'],
    ['small tree quote in thousands', { quotes: { trees: usd(15000) } }, 'quotes.trees.value'],
    ['project quote in billions', { quotes: { project_capex: usd(0.9) } }, 'quotes.project_capex.value'],
    ['host weight in thousands of tonnes', { quantities: { ...ALL, host_tonnes: 25 } }, 'quantities.host_tonnes'],
    ['SURF length in metres', { quantities: { ...ALL, surf_km: 800 } }, 'quantities.surf_km'],
    ['water depth in kilometres', { water_depth_m: 0.9 }, 'water_depth_m'],
    ['operating cost in cents', { quotes: { opex_per_boe: { ...usd(900), cost_scope: 'lifting' } } }, 'quotes.opex_per_boe.value'],
  ])('%s gives a warning', (_label, change, field) => {
    const [warning] = unitWarnings(envelope({ ...base, ...change }));
    expect(warning).toContain(field);
    expect(warning).toMatch(/ordinary range/);
  });

  test.each([
    ['one shallow well', { development_type: 'subsea_tieback', water_depth_m: 80, quantities: { wells: 1, trees: 1, surf_km: 6 },
      quotes: { project_capex: usd(60, 2018), trees: usd(5, 2021), surf_km: usd(15, 2021) } }],
    ['large deepwater project', { development_type: 'new_host_fpso', water_depth_m: 1800, quantities: { wells: 44, trees: 44, surf_km: 140, host_tonnes: 330000 },
      quotes: { project_capex: usd(9000, 2021), trees: usd(700, 2020), surf_km: usd(1600, 2022), host_tonnes: usd(2500, 2022) } }],
    ['long tieback', { development_type: 'subsea_tieback', quantities: { tieback_km: 150, umbilical_km: 150, surf_km: 300 }, quotes: { umbilical_km: usd(90, 2020) } }],
  ])('%s is ordinary', (_label, args) => {
    expect(unitWarnings(envelope(args))).toEqual([]);
  });
});

describe('the bundled rows', () => {
  test('are pinned: an altered or shortened table is refused', () => {
    expect(() => tool.parseReference(rowsText, about, {})).not.toThrow();
    expect(() => tool.parseReference(rowsText.replace('12.2', '12.3'), about, {})).toThrow(/sha256/);
    expect(() => tool.parseReference(rowsText, { ...about, counts: { ...about.counts, register: 1 } }, {})).toThrow(/row count/);
  });

  test('name their source tables and keep the open licence question visible', () => {
    expect(about.worldenergydata_commit).toMatch(/^[0-9a-f]{40}$/);
    for (const table of about.tables) {
      expect(table.licence).toBeNull();
      expect(table.licence_note).toMatch(/not recorded/);
      for (const file of table.files) expect(file.address).toContain(about.worldenergydata_commit);
    }
  });

  test('hold no source quotes, operators, partners, e-mail addresses or local paths', () => {
    const keys = new Set([...rows.unit_rates, ...rows.register].flatMap(Object.keys));
    for (const key of ['quoted_text', 'operator', 'partners']) expect(keys).not.toContain(key);
    expect(rowsText).not.toMatch(/[\w.+-]+@[\w-]+\.\w+|"\/(home|mnt|Users)\//);
  });

  test('cover the development types that the schema offers', () => {
    expect([...new Set(rows.register.map(r => r.development_type))].sort()).toEqual([...TYPES].sort());
  });
});
