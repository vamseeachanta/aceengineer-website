// Page tool of the riser wall article: the browser engine must equal the live Deckhand replies
// (ten cases, 31 December 2026), the tools run locally and the default result printed on the page.
// Figure 1 must hold exactly the plotted rows of the installed riser data file.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const E = require('../../assets/js/riser-wall-engine.js');
const live = JSON.parse(fs.readFileSync(path.join(root, 'tests/js/fixtures/articles/riser-wall/page-tool-live.json'), 'utf8'));
const page = fs.readFileSync(path.join(root, 'content/blog/riser-wall-thickness-pressure-and-tension.html'), 'utf8');
const tools = {
  burst: require('../../mcp-server/tools/pipe-burst'),
  collapse: require('../../mcp-server/tools/pipe-collapse'),
  combined: require('../../mcp-server/tools/pipe-combined-loading'),
};

const input = c => ({ od_m: c.inputs.od_m, wall_mm: c.inputs.nominal_wall_mm, smys: c.inputs.smys_mpa,
  smts: c.inputs.smts_mpa, depth_m: c.inputs.depth_m, pressure_mpa: c.inputs.pressure_mpa, tension_kn: c.inputs.top_tension_kn });
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

// Pairs of (engine value, live value) for one case.
function pairs(c) {
  const r = E.check(input(c));
  return [
    ['burst pressure', r.burst.burst_pressure_mpa, c.pipe_burst.burst_pressure_mpa],
    ['allowable', r.burst.allowable_pressure_mpa, c.pipe_burst.allowable_pressure_mpa],
    ['burst', r.burst.utilisation, c.pipe_burst.utilisation],
    ['yield pressure', r.collapse.yield_pressure_mpa, c.pipe_collapse.yield_pressure_mpa],
    ['elastic pressure', r.collapse.elastic_collapse_pressure_mpa, c.pipe_collapse.elastic_collapse_pressure_mpa],
    ['collapse pressure', r.collapse.collapse_pressure_mpa, c.pipe_collapse.collapse_pressure_mpa],
    ['water pressure', r.collapse.water_pressure_mpa, c.pipe_collapse.water_pressure_mpa],
    ['collapse', r.collapse.utilisation, c.pipe_collapse.utilisation],
    ['yield tension', r.combined.yield_tension_kn, c.pipe_combined_loading.yield_tension_kn],
    ['combined', r.combined.utilisation, c.pipe_combined_loading.utilisation],
  ];
}

test('ten live cases, from one server commit, passing and failing each check', () => {
  expect(live.cases).toHaveLength(10);
  expect(live.called).toBe('2026-12-31');
  for (const key of ['pipe_burst', 'pipe_collapse', 'pipe_combined_loading']) {
    const verdicts = new Set(live.cases.map(c => c[key].pass_fail));
    expect(key === 'pipe_combined_loading' || verdicts.has('FAIL')).toBe(true);
    expect(verdicts.has('PASS')).toBe(true);
  }
  // Both burst forms are covered.
  expect(live.cases.some(c => c.inputs.od_m / (c.inputs.nominal_wall_mm / 1000 - 0.001) <= 15)).toBe(true);
});

test.each(live.cases.map(c => [c.id, c.label, c]))('case %i (%s): the page engine equals the live replies', (id, label, c) => {
  for (const [name, mine, theirs] of pairs(c)) expect([name, rel(mine, theirs) < 1e-12]).toEqual([name, true]);
  const r = E.check(input(c));
  const verdict = u => (u <= 1 + 1e-9 ? 'PASS' : 'FAIL');
  expect(verdict(r.burst.utilisation)).toBe(c.pipe_burst.pass_fail);
  expect(verdict(r.collapse.utilisation)).toBe(c.pipe_collapse.pass_fail);
  expect(verdict(r.combined.utilisation)).toBe(c.pipe_combined_loading.pass_fail);
});

test('the largest difference from the live replies is below 1e-12, as the page states', () => {
  const worst = Math.max(...live.cases.flatMap(c => pairs(c).map(([, a, b]) => rel(a, b))));
  expect(worst).toBeLessThan(1e-12);
  expect(page).toContain('below 1 part in 10<sup>12</sup>');
});

test.each(live.cases.map(c => [c.id, c]))('case %i: the page engine equals the tools run locally', (id, c) => {
  const x = input(c);
  const t = (x.wall_mm - 1) / 1000;
  const section = { outside_diameter_m: x.od_m, wall_thickness_m: t, smys_mpa: x.smys };
  const b = tools.burst.compute({ ...section, smts_mpa: x.smts, burst_design_factor: 0.75,
    net_internal_pressure_mpa: x.pressure_mpa, pressure_type: 'design_pressure' }).result;
  const k = tools.collapse.compute({ ...section, youngs_modulus_mpa: 207000, poisson_ratio: 0.3,
    manufacturing: 'seamless', water_depth_m: x.depth_m }).result;
  const m = tools.combined.compute({ ...section, smts_mpa: x.smts, internal_pressure_mpa: x.pressure_mpa,
    external_pressure_mpa: 0, effective_tension_kn: x.tension_kn, load_condition: 'operational' }).result;
  const r = E.check(x);
  expect(rel(r.burst.utilisation, b.utilisation)).toBeLessThan(1e-12);
  expect(rel(r.collapse.utilisation, k.utilisation)).toBeLessThan(1e-12);
  expect(rel(r.combined.utilisation, m.utilisation)).toBeLessThan(1e-12);
});

test('the lightest passing wall of the worked case is 17.73 mm, bracketed by live calls', () => {
  const x = { ...E.DEFAULTS };
  expect(E.lightestWall(x)).toBe(17.73);
  const { pass, fail } = live.lightest_wall_bracket;
  const at = mm => E.check({ ...x, wall_mm: mm }).burst.utilisation;
  expect(rel(at(pass.nominal_mm), pass.utilisation)).toBeLessThan(1e-12);
  expect(rel(at(fail.nominal_mm), fail.utilisation)).toBeLessThan(1e-12);
  expect([pass.pass_fail, fail.pass_fail]).toEqual(['PASS', 'FAIL']);
});

test('the default result printed on the page is what the engine gives for the worked case', () => {
  const x = { ...E.DEFAULTS };
  const r = E.check(x);
  const block = page.split('<!-- gen:tool-default -->')[1].split('<!-- /gen:tool-default -->')[0];
  expect(block).toContain(`>${E.sentence(x, r, E.lightestWall(x))}<`);
  for (const c of r.checks) expect(block).toContain(`<td>${c.name}</td><td class="t">${c.where}</td><td>${E.fmt(c.utilisation, 3)}</td>`);
  for (const [id, v] of [['rw-od', '273.05'], ['rw-wall', '19.05'], ['rw-depth', '1400'], ['rw-pressure', '34.5'], ['rw-tension', '2121.27']]) {
    expect(page).toContain(`id="${id}" type="number" inputmode="decimal" step="any" value="${v}"`);
  }
});

test('grades are the API minimum strengths in ksi converted to MPa; X65 is the worked case', () => {
  const x65 = E.GRADES.find(g => g.name === 'X65');
  expect([x65.smys, x65.smts]).toEqual([448.16, 530.9]);
  expect(E.GRADES.find(g => g.name === 'P110')).toMatchObject({ smys: 758.42, smts: 861.84 });
});

test('outside the tool limits no number is given', () => {
  const base = { ...E.DEFAULTS };
  expect(E.validate(base)).toEqual([]);
  expect(E.validate({ ...base, depth_m: 4500 }).length).toBeGreaterThan(0);
  expect(E.validate({ ...base, wall_mm: 1.5 }).length).toBeGreaterThan(0);
  expect(E.validate({ ...base, smts: 400 }).length).toBeGreaterThan(0);
  expect(E.validate({ ...base, od_m: NaN }).length).toBeGreaterThan(0);
});

describe('Figure 1 and the installed riser data', () => {
  const lines = fs.readFileSync(path.join(root, 'assets/data/riser-wall/existing-risers.csv'), 'utf8').trim().split('\n');
  // Minimal CSV reader for quoted fields.
  const parse = line => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (q && ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') q = !q;
      else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = parse(lines[0]);
  const rows = lines.slice(1).map(l => Object.fromEntries(parse(l).map((v, i) => [head[i], v])));

  test('every row states at least two of depth, diameter and wall, with a source and a read date', () => {
    for (const r of rows) {
      expect([r.water_depth_m, r.od_m, r.wall_m].filter(Boolean).length).toBeGreaterThanOrEqual(2);
      expect(r.source_url).toMatch(/^https:\/\//);
      expect(r.date_read).toBe('2026-12-31');
      expect(r.figure_read).toBe('no');
      expect(r.plotted).toBe(r.water_depth_m && r.od_m && r.wall_m ? 'yes' : 'no');
    }
  });

  test('at least eight installed risers are plotted, and the page states how many', () => {
    const installed = rows.filter(r => r.kind === 'installed' && r.plotted === 'yes');
    expect(installed.length).toBeGreaterThanOrEqual(8);
    expect(page).toContain(`all ${installed.length} installed risers found in open sources`);
    const svg = page.split('id="figure-1-svg"')[1].split('</svg>')[0];
    const markers = (svg.match(/<g><title>/g) || []).length;
    expect(markers).toBe(rows.filter(r => r.plotted === 'yes').length + 1); // plus the worked case
    expect(svg).toContain('id="rw-you"');
  });

  test('the summary range of wall/D is the range of the plotted installed risers', () => {
    const ratios = rows.filter(r => r.kind === 'installed' && r.plotted === 'yes').map(r => r.wall_m / r.od_m);
    expect(page).toContain(`(${Math.min(...ratios).toFixed(3)} to ${Math.max(...ratios).toFixed(3)})`);
    expect(page).toContain(`ratio, ${(19.05 / 273.05).toFixed(3)}, is above all`);
    expect((19.05 / 273.05)).toBeGreaterThan(Math.max(...ratios));
  });
});
