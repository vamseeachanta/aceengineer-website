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

test('the 2023 award and quote use the same 37 km of flowlines', () => {
  const e = element(envelope({
    quantities: { surf_km: 37, umbilical_km: 47 }, quotes: { surf_km: usd(650, 2023) },
  }), 'surf_km');
  const row = e.source_rows.find(r => r.id === 'inst-sakarya-subsea7-2023');
  expect(row.published.low).toBeCloseTo(750 / 37, 12);
  expect(row.restated_usd_2026.low).toBe(21.0684);
  expect(e.quote.position).toMatchObject({ unit_value: 18.2592, row_positions: { below: 1, within: 2, above: 7 } });
});

test('the 2010 award exceeds USD 230 million for 12 trees and has no published ceiling', () => {
  const e = element(envelope({ quantities: { trees: 4 }, quotes: { trees: usd(108) } }), 'trees');
  const row = e.source_rows.find(r => r.id === 'sub-jack-stmalo-cameron-2010');
  expect(row).toMatchObject({
    value_kind: 'lower_bound', published: { value: null, low: 230 / 12, high: null },
    restated_usd_2026: { value: null, low: 24.8176, high: null },
  });
  expect(e.range).toMatchObject({ open_ended_rows: 1, point_rows: 0 });
  expect(e.quote.position).toMatchObject({ unit_value: 27, row_positions: { below: 0, within: 2, above: 3 } });
});

test('umbilical lengths cite the measurement documents independently of project costs', () => {
  const reply = envelope({ development_type: 'subsea_tieback', quantities: { umbilical_km: 32, wells: 4 } });
  const check = reply.result.quantity_checks.find(c => c.quantity === 'umbilical_km');
  expect(check.range).toMatchObject({ n_rows: 6, source_years: [2016, 2018, 2019, 2025, 2026], rows_without_source_year: 1 });
  const rows = check.source_rows;
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ value: 67, source_url: expect.stringContaining('ogj.com/drilling-production/production-operations/field-start-ups/article/17278719/') }),
    expect.objectContaining({ value: 15, source_url: expect.stringContaining('anpg.co.ao/wp-content/uploads/2025/06/0.ANPG_Newsletter_Primeiro_Oleo_Edicao_39_web.pdf'), page_reference: 'p. 2' }),
    expect.objectContaining({ value: 20, source_url: expect.stringContaining('subsea7.com/en/media/company-news/2026/Subsea7_awarded_contract_offshore_Equatorial_Guinea.html') }),
    expect.objectContaining({ value: 105, source_url: expect.stringContaining('subsea7.com/content/dam/subsea7-corporate2018/Company_News/2016/SUBC%20Atoll%20F.pdf'), page_reference: 'p. 1' }),
  ]));
  const id = rows.find(r => r.value === 15).id;
  expect(element(reply, 'project_capex').source_rows.find(r => r.id === id).source_url).toContain('echanges.dila.gouv.fr/');
});

test('the 2015 lower bound covers both the export and condensate lines', () => {
  const e = element(envelope({ quantities: { surf_km: 55.6 }, quotes: { surf_km: usd(155, 2015) } }), 'surf_km');
  const row = e.source_rows.find(r => r.id === 'inst-culzean-subsea7-2015');
  expect(row.published.low).toBeCloseTo(150 / (52 + 3.6), 12);
  expect(row.scope_note).toMatch(/3\.6 km/);
  expect(e.range.low).toBe(3.1365);
  expect(e.scaled_range.low).toBe(174.3882);
  expect(e.quote.position.span_position).toBe('within span');
});

test('an exact three-well sanction matches one project and falls below two', () => {
  const position = value => element(envelope({
    development_type: 'new_host_fixed', quantities: { wells: 3 }, quotes: { project_capex: usd(value, 2022) },
  }), 'project_capex').quote.position;
  expect(position(706)).toMatchObject({
    unit_value: 260.1648, span_position: 'within span', row_positions: { below: 2, within: 1, above: 0 },
  });
  expect(position(705.99999).span_position).toBe('below span');
});

test('SURF equipment varies by award and the 190 km denominator excludes cable length', () => {
  const reply = envelope({ quantities: { surf_km: 190 }, quotes: { surf_km: usd(750, 2023) } });
  const e = element(reply, 'surf_km');
  expect(e.basis).toMatch(/varies by award/);
  expect(reply.assumptions.join(' ')).not.toMatch(/SURF rate per km carries risers and umbilicals/);
  const row = e.source_rows.find(r => r.id === 'inst-qatargas-mcdermott-2023');
  expect(row.scope_note).toMatch(/190 km.*pipeline.*cable/);
  expect(row.derivation).toContain('750 / 190');
  expect(row.published.low).toBeCloseTo(750 / 190, 12);
  expect(e.quote.position.row_positions.within).toBe(3);
});

test('the 25,000 tonne upper bound is for fixed-platform topsides only', () => {
  const e = element(envelope({ quantities: { host_tonnes: 25000 }, quotes: { host_tonnes: usd(1250, 2012) } }), 'host_tonnes');
  expect(e.basis).toMatch(/topsides only.*floating host/i);
  const row = e.source_rows.find(r => r.restated_usd_2026.value === e.range.high);
  expect(row.notes).toMatch(/fixed.platform topsides only/i);
  expect(e.range.high).toBe(57805);
  expect(e.quote.position.row_positions.within).toBe(1);
});

test('a quote at the end of the range is within it, and one a millionth beyond is not', () => {
  // Compare against the unrounded endpoints, even when a nearby quote displays the same four decimals.
  const low = 10.42 * 1.016586;
  const high = 24.39 * 1.261444;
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

  // Rebuilding with scripts/mcp/build_cost_crosscheck_snapshot.py from a clean worldenergydata
  // checkout at 942a0d741ad8 wrote these files byte for byte. The six source CSV hashes are those
  // of that checkout. A changed snapshot must be rebuilt from its source and this pin updated.
  test('match the rebuild from worldenergydata 942a0d741ad8', () => {
    expect(about.worldenergydata_commit).toBe('942a0d741ad85c8913fe3f39bdba62bcd98c003a');
    expect(about.rows_sha256).toBe('f0aa52d6c45f8db25aabd0ee8e90ce8ac062a0f316b030d6d39efa4387ce86eb');
    expect(about.counts).toEqual({ unit_rates: 22, register: 165, opex_pending: 8 });
    const hashes = Object.fromEntries(about.tables.flatMap(t => t.files.map(f => [f.path, f.sha256.slice(0, 12)])));
    expect(hashes).toEqual({
      'data/modules/cost/curated/unit_rates.csv': 'f30bb2bfa331',
      'data/modules/cost/staging/africa-middle-east-2016-2026.csv': 'f9a772b0c492',
      'data/modules/cost/staging/americas-2016-2026.csv': '7a8775fb1a4c',
      'data/modules/cost/staging/asia-pacific-caspian-2016-2026.csv': '0e66d03576a5',
      'data/modules/cost/staging/europe-2016-2026.csv': '321b52a9df6d',
      'data/modules/cost/curated/field_opex_observations.csv': 'ba275cd2bb6f',
    });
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
