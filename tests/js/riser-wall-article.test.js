// Riser wall article: the stored replies of the public server (30 December 2026) must equal the
// tools run locally, the engine record and the numbers printed on the page.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const dir = path.join(root, 'tests/js/fixtures/articles/riser-wall');
const page = fs.readFileSync(path.join(root, 'content/blog/riser-wall-thickness-pressure-and-tension.html'), 'utf8');
const text = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const engine = JSON.parse(fs.readFileSync(path.join(dir, 'engine.json'), 'utf8'));
const tools = {
  ttr_static_screen: require('../../mcp-server/tools/ttr-static-screen'),
  pipe_burst: require('../../mcp-server/tools/pipe-burst'),
  pipe_collapse: require('../../mcp-server/tools/pipe-collapse'),
  pipe_combined_loading: require('../../mcp-server/tools/pipe-combined-loading'),
};
const calls = fs.readdirSync(dir).filter(f => /^\d/.test(f)).sort()
  .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const call = name => calls.find(c => c.tool === name);
const row = inches => engine.rows.find(r => r.nominal_in === inches);
const close = (a, b, rel = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(b)));

test('five stored calls, each from the public server with the screening notice', () => {
  expect(calls.map(c => c.tool)).toEqual(['ttr_static_screen', 'pipe_burst', 'pipe_burst', 'pipe_collapse', 'pipe_combined_loading']);
  for (const c of calls) {
    expect(c.notice).toBe('Screening result. Verify with a qualified engineer before use.');
    expect(c.warnings).toEqual([]);
  }
});

test.each(calls.map(c => [c.tool, c]))('%s: the local tool gives the stored reply', (name, c) => {
  const { result } = tools[name].compute(c.arguments);
  for (const [key, value] of Object.entries(c.result)) {
    if (typeof value === 'number') close(result[key], value);
    else expect(result[key]).toEqual(value);
  }
});

test('the engine record agrees with the tools for the carried and thinner walls', () => {
  const carried = row(0.75);
  close(carried.top_tension_kn, call('ttr_static_screen').result.top_tension_n / 1000);
  close(carried.burst, calls[1].result.utilisation);
  close(row(0.7).burst, calls[2].result.utilisation);
  close(carried.collapse, call('pipe_collapse').result.utilisation);
  // The combined call carries the top tension rounded to 0.01 kN.
  close(carried.combined, call('pipe_combined_loading').result.utilisation, 1e-6);
  expect(engine.first_pass_in).toBe(0.7);
  expect(engine.next_in).toBe(0.75);
});

test('the page prints the tool results', () => {
  const ttr = call('ttr_static_screen').result;
  const fmt = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const shown = [
    `${fmt(ttr.submerged_weight_n_per_m, 1)} N/m`, `${fmt(ttr.top_tension_n / 1000, 1)} kN`,
    `${fmt(ttr.base_tension_n / 1000, 1)} kN`, `${fmt(ttr.geometric_stroke_m, 3)} m`, `${fmt(ttr.angle_lower_deg, 2)}°`,
    `${fmt(calls[1].result.burst_pressure_mpa, 2)} MPa`, `${fmt(calls[1].result.allowable_pressure_mpa, 2)} MPa`,
    fmt(calls[1].result.utilisation, 3), fmt(calls[2].result.utilisation, 3),
    `${fmt(calls[2].result.allowable_pressure_mpa, 2)} MPa`,
    `${fmt(call('pipe_collapse').result.collapse_pressure_mpa, 2)} MPa`,
    `${fmt(call('pipe_collapse').result.allowable_pressure_mpa, 2)} MPa`,
    `${fmt(call('pipe_collapse').result.water_pressure_mpa, 2)} MPa`, fmt(call('pipe_collapse').result.utilisation, 3),
    fmt(call('pipe_combined_loading').result.pressure_ratio, 3), fmt(call('pipe_combined_loading').result.tension_ratio, 3),
    fmt(call('pipe_combined_loading').result.combined_load_ratio, 3), fmt(call('pipe_combined_loading').result.utilisation, 3),
  ];
  for (const s of shown) expect(text).toContain(s);
});

test('the page links the documentation of each tool it uses', () => {
  for (const name of [...Object.keys(tools), 'riser_top_tension']) {
    expect(page).toContain(`docs/mcp/tools/${name}.md`);
    expect(fs.existsSync(path.join(root, `docs/mcp/tools/${name}.md`))).toBe(true);
  }
});

test('the page states that API RP 1111 and its 0.75 factor are for pipelines, not this riser', () => {
  const summary = text.slice(text.indexOf(' Executive summary '), text.indexOf(' What you can do here '));
  expect(text.indexOf(' Executive summary ')).toBeGreaterThan(0);
  expect(summary).toContain('API RP 1111 is a pipeline practice');
  expect(summary).toContain('outside its scope');
  expect(summary).toContain('borrowed factor');
  expect(text).toContain('pipeline riser value named in the pipe_burst documentation');
  expect(text).not.toMatch(/the riser value named/);
  expect(text).not.toMatch(/(?<!pipeline )riser (burst design )?factor (of )?0\.75/);
});

// Second read s6: no link may lead to an article that is not in this repository, and the
// combined-check sentence must name the quantity each ratio is a fraction of.
test('every site link to a page leads to a page in content/', () => {
  const hrefs = [...page.matchAll(/["'](\/[a-z0-9-]+\/[^"'#?\s]*\.html)/g)].map(m => m[1]);
  expect(hrefs).toContain('/calculators/wall-thickness.html');
  const missing = hrefs.filter(h => !fs.existsSync(path.join(root, 'content', h)));
  expect(missing).toEqual([]);
});

test('the tension section states each ratio against its own base and the tubing as the first barrier', () => {
  const r = call('pipe_combined_loading').result;
  const f2 = v => v.toFixed(2);
  const f3 = v => v.toFixed(3);
  const limit = 0.80 * 0.75 * r.burst_pressure_mpa;  // pipe_burst design limit, 37.42 MPa
  expect(text).toContain(`Pressure is ${f3(r.pressure_ratio)} of the burst pressure, ${f2(r.burst_pressure_mpa)} MPa, and tension ${f3(r.tension_ratio)} of the yield tension, ${Math.round(r.yield_tension_kn).toLocaleString('en-US')} kN.`);
  expect(text).toContain(`Against its design limit of ${f2(limit)} MPa (0.80 × 0.75 × ${f2(r.burst_pressure_mpa)}), pressure is at ${f3(34.5 / limit)}.`);
  expect(text).toContain(`Combined, the root sum of squares is ${f3(r.combined_load_ratio)} against a limit of ${f2(r.combined_load_limit)}, a utilisation of ${f3(r.utilisation)}.`);
  expect(text).toContain('The tubing is the first barrier and needs its own check');
  expect(text).not.toMatch(/of their limits|second barrier|without tension/);
});

test('the summary states the under-tolerance condition and the field and errors use one name', () => {
  expect(text).toContain('at least 17.73 mm of wall on its 273.05 mm casing to pass three static checks, with no mill under-tolerance (19.70 mm with 10 %)');
  expect((17.73 / 0.90).toFixed(2)).toBe('19.70');
  expect(page).toContain('Project design pressure, net of outside pressure (MPa)<input id="rw-pressure"');
  const E = require('../../assets/js/riser-wall-engine.js');
  expect(E.validate({ ...E.DEFAULTS, pressure_mpa: -1 })).toEqual(['Project design pressure must be 0 to 1,000 MPa.']);
  expect(E.validate({ ...E.DEFAULTS, tension_kn: -1 })).toEqual(['Effective tension must be 0 to 1,000,000 kN.']);
  expect(E.validate({ ...E.DEFAULTS, pressure_mpa: NaN })).toEqual(['Project design pressure must be a number.']);
});
