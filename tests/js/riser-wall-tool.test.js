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

test('grades are assumed nominal whole-ksi strengths converted to MPa; X65 is the worked case', () => {
  expect(E.GRADES.every(g => g.basis === 'assumed')).toBe(true);
  expect(page).toContain('Grade strengths are assumed whole-ksi figures, not checked against API 5L or 5CT');
  expect(fs.readFileSync(path.join(root, 'assets/js/riser-wall-engine.js'), 'utf8')).not.toContain('as API 5L (PSL 2) and API 5CT state them');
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

describe('direct engine calls use the same input limits as the page', () => {
  test.each(['pressure_mpa', 'depth_m', 'tension_kn', 'od_m', 'wall_mm', 'smys', 'smts'])(
    'invalid %s cannot give a verdict, component index or wall', field => {
      for (const bad of [null, '', ' ', '1', 'bad', false, true, NaN, Infinity, new Date(0), {}, [], undefined, -1]) {
        const x = { ...E.DEFAULTS, [field]: bad };
        const errors = E.validate(x);
        expect(errors.length).toBeGreaterThan(0);
        expect(E.check(x)).toEqual({ passes: false, errors });
        expect(E.componentChecks(x, ['burst'], 'top')).toEqual({ errors });
        expect(E.lightestWall(x)).toBeNull();
      }
    });

  test('the search validates the supplied wall before replacing it and accepts explicit zero loads', () => {
    const zero = { ...E.DEFAULTS, depth_m: 0, pressure_mpa: 0, tension_kn: 0 };
    expect(E.check(zero).passes).toBe(true);
    expect(E.lightestWall(zero)).toBe(2);
    const { wall_mm, ...missingWall } = zero;
    for (const x of [missingWall, { ...zero, wall_mm: 251.01 }, null, {}]) {
      expect(E.lightestWall(x)).toBeNull();
    }
  });

  test('component names and station labels must come from the page choices', () => {
    for (const keys of ['burst', ['collapse', 'bad'], ['burst', null], [], null, true, NaN]) {
      expect(() => E.componentChecks(E.DEFAULTS, keys, 'top')).toThrow(TypeError);
    }
    for (const station of [null, false, '', 'bad', NaN, new Date(0)]) {
      expect(() => E.check(E.DEFAULTS, station)).toThrow(TypeError);
      expect(() => E.componentChecks(E.DEFAULTS, ['burst'], station)).toThrow(TypeError);
    }
  });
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

  test('each pipe record has a size, provenance and an explicit service and pipe field', () => {
    for (const r of rows) {
      expect(r.pipe).toMatch(/^(outer casing|inner casing|tubing|carrier pipe|flowline|riser main tube|not stated)$/);
      expect(r.service).toBeTruthy();
      expect(r.od_as_printed).toBeTruthy();
      expect(r.tension_as_printed).toBeTruthy();
      expect(r.design_pressure_as_printed).toBeTruthy();
      expect(r.source_url).toMatch(/^https:\/\//);
      expect(r.date_read).toBe('2026-12-31');
      expect(r.figure_read).toBe(r.asset === 'Campos Basin casing model' ? 'yes' : 'no');
      expect(r.plotted).toBe(r.water_depth_m && r.od_m && r.wall_m ? 'yes' : 'no');
    }
  });

  test('at least eight installed risers are plotted, and the page states how many', () => {
    const installed = rows.filter(r => r.kind === 'installed' && r.plotted === 'yes');
    expect(installed.length).toBeGreaterThanOrEqual(8);
    expect(page).toContain(`above the ${installed.length} installed pipe records plotted`);
    expect(page).not.toContain('installed risers found in open sources');
    const svg = page.split('id="figure-1-svg"')[1].split('</svg>')[0];
    const markers = (svg.match(/<g data-kind=/g) || []).length;
    expect(svg).toContain('data-pressure="6000"');
    expect(markers).toBe(rows.filter(r => r.plotted === 'yes').length);
    expect(svg).toContain('id="rw-you"');
  });

  test('class marks do not turn a bore, operating limit or auxiliary line pressure into a pipe rating', () => {
    const find = name => rows.find(r => r.asset.includes(name));
    expect(find('Chikyu')).toMatchObject({ od_m: '', wall_m: '', plotted: 'no', pressure_psi: '' });
    expect(find('Chikyu').od_as_printed).toContain('19.5 in ID');
    expect(find('Auger TLP export').pressure_psi).toBe('');
    expect(find('51200')).toMatchObject({ riser_type: 'marine', pressure_psi: '', wall_m: '0.0127' });
    expect(rows.filter(r => r.asset.includes('Hoover')).map(r => [r.riser_type, r.pipe, r.pressure_psi]))
      .toEqual([['surface', 'outer casing', '3000'], ['surface', 'inner casing', '6000']]);
    expect(rows.filter(r => r.riser_type === 'dual').map(r => r.pipe)).toContain('tubing');
    expect(find('K2 North').riser_type).toBe('scr');
    expect(rows.some(r => r.service === 'not stated')).toBe(true);
    for (const r of rows.filter(r => r.plotted === 'yes')) {
      expect(page).toContain('data-kind="' + r.riser_type + '" data-pressure="' + r.pressure_psi + '"');
    }
  });

  test('the Campos Basin wall is read from Fig. 1 of the cited paper and plotted', () => {
    const r = rows.find(x => x.asset === 'Campos Basin casing model');
    // Fig. 1, section A-A: 13-3/8 in x 0.514 in, 72 lb/ft; 0.514 x 25.4 = 13.0556 mm.
    expect(r).toMatchObject({ wall_m: '0.0130556', wall_as_printed: '0.514 in', plotted: 'yes', figure_read: 'yes' });
    expect(r.notes).not.toContain('No explicit wall');
    expect(page).not.toContain('No explicit wall');
    expect((Number(r.wall_m) / Number(r.od_m)).toFixed(4)).toBe('0.0384');
    expect(page).toContain('Drilling riser, high-pressure surface stack · 6 rows · 3 plotted');
  });

  test('no rig sheet is cited for a 19.5 in bore; the 21 in sheets give 19.75 and 20 in', () => {
    expect(page).not.toMatch(/rig sheet[^.]*19\.5/);
    for (const name of ['55382', '51200']) {
      const r = rows.find(x => x.asset.includes(name));
      const bore = (Number(r.od_m) - 2 * Number(r.wall_m)) / 0.0254;
      expect(bore).not.toBeCloseTo(19.5, 3);
    }
  });

  test('the summary range of wall/D is the range of the plotted installed risers', () => {
    const ratios = rows.filter(r => r.kind === 'installed' && r.plotted === 'yes').map(r => r.wall_m / r.od_m);
    expect(page).toContain(`(${Math.min(...ratios).toFixed(3)} to ${Math.max(...ratios).toFixed(3)})`);
    expect(page).toContain(`ratio, ${(19.05 / 273.05).toFixed(3)}, is above the`);
    expect((19.05 / 273.05)).toBeGreaterThan(Math.max(...ratios));
  });
});

describe('verdict sentence', () => {
  const x = { ...E.DEFAULTS };
  const light = E.lightestWall(x);

  test('17.725 mm fails and prints as typed, so it never reads as the passing 17.73 mm', () => {
    const y = { ...x, wall_mm: 17.725 };
    const r = E.check(y);
    expect(r.passes).toBe(false);
    expect(E.sentence(y, r, light)).toBe('The 17.725 mm wall fails; the highest check is burst at the top, 1.000, '
      + 'and the lightest wall that passes, to 0.01 mm, is 17.73 mm.');
    expect(E.wallText(19.05)).toBe('19.05');
    expect(E.wallText(12.7)).toBe('12.70');
    expect(E.wallText(17.7251234567)).toBe('17.7251234567');
  });

  test.each([
    ['NaN', NaN], ['null', null], ['true', true], ['text', '17.725'], ['Infinity', Infinity],
    ['Date', new Date(0)], ['object', {}], ['undefined', undefined],
  ])('a wall of %s is refused', (label, v) => {
    const y = { ...x, wall_mm: v };
    expect(() => E.sentence(y, E.check({ ...x }), light)).toThrow(TypeError);
  });

  test.each([['NaN', NaN], ['true', true], ['text', '17.73'], ['undefined', undefined], ['1 mm', 1]])(
    'a lightest wall of %s is refused', (label, v) => {
      expect(() => E.sentence(x, E.check(x), v)).toThrow(TypeError);
    });

  test('missing inputs or a missing check result are refused', () => {
    expect(() => E.sentence(null, E.check(x), light)).toThrow(TypeError);
    expect(() => E.sentence({}, E.check(x), light)).toThrow(TypeError);
    expect(() => E.sentence(x, {}, light)).toThrow(TypeError);
    expect(E.sentence(x, E.check(x), null)).toMatch(/no wall up to 40 % of the diameter passes\.$/);
    expect(E.validate(null)).toEqual(['The inputs must be given.']);
    expect(E.validate({ ...x, wall_mm: true })).toEqual(['Nominal wall must be a number.']);
  });
});

describe('mill under-tolerance is stated, with numbers the engine gives', () => {
  const x = { ...E.DEFAULTS };
  const burst = (w, f) => E.check({ ...x, wall_mm: w * f }).burst.utilisation;
  const first = f => { for (let n = 200; n < 4000; n += 1) if (E.check({ ...x, wall_mm: n / 100 * f }).passes) return n / 100; return null; };

  test('the page says none is deducted, next to the verdict and in Limits', () => {
    const fixed = page.split('<p class="tnote">Fixed:')[1].split('</p>')[0];
    expect(fixed).toContain('no mill under-tolerance deducted');
    const limits = page.split('<h2 id="limits">')[1].split('</ul>')[0];
    expect(limits).toContain('No mill under-tolerance is deducted');
    expect(page).toContain('divide the lightest passing wall by the fraction the tolerance leaves (0.90 for 10 %) and round up');
    expect(fixed).toContain('with 10 % the worked case needs 20.24 mm');
  });

  test('with 10 % off: 17.78 and 19.05 mm fail, 20.24 mm passes, lightest 19.70 mm', () => {
    expect(E.fmt(burst(17.78, 0.9), 3)).toBe('1.122');
    expect(E.fmt(burst(19.05, 0.9), 3)).toBe('1.038');
    expect(E.fmt(burst(20.24, 0.9), 3)).toBe('0.970');
    expect(first(0.9)).toBe(19.7);
    expect(page).toContain('17.78 mm fails burst at 1.122 and 19.05 mm at 1.038; the lightest passing wall is 19.70 mm, and the next candidate, 20.24 mm, passes at 0.970');
  });

  test('with 12.5 % off: 20.24 mm fails at 1.001 and the lightest is 20.26 mm', () => {
    expect(E.fmt(burst(20.24, 0.875), 3)).toBe('1.001');
    expect(first(0.875)).toBe(20.26);
    expect(page).toContain('20.24 mm fails burst at 1.001 and the lightest passing wall is 20.26 mm');
  });
});

test('the paragraph under Figure 1 states no unchecked cause, and cites the checked 2RD wall', () => {
  expect(page).not.toContain('mainly because');
  expect(page).toContain('thicker than the installed risers is not established');
  expect(page).toContain('passes at 15.11 mm (wall/D 0.055)');
  expect((15.11 / 273.05).toFixed(3)).toBe('0.055');
});

test('a wall search cannot issue a result beyond the MCP checked-wall range', () => {
  const x = { ...E.DEFAULTS, od_m: 1, pressure_mpa: 230 };
  expect(E.lightestWall(x)).toBeNull();
  expect(E.sentence(x, E.check(x), null)).toContain('no wall within the search limits');
});

test('partial methods run only the named pipe checks and carry no pass flag', () => {
  const x = E.DEFAULTS;
  for (const key of ['burst', 'collapse', 'combined']) {
    const r = E.componentChecks(x, [key], 'hang-off');
    expect(r[key]).toEqual(E.check(x)[key]);
    expect(r.checks.map(c => c.key)).toEqual([key]);
    expect(r).not.toHaveProperty('passes');
    for (const other of ['burst', 'collapse', 'combined'].filter(k => k !== key)) expect(r).not.toHaveProperty(other);
  }
});

test('all reported pipes have one kind and unresolved records never acquire a plot coordinate', () => {
  const data = fs.readFileSync(path.join(root, 'assets/data/riser-wall/existing-risers.csv'), 'utf8');
  expect(data).toContain('Na Kika');
  expect(data).not.toContain(',hybrid,');
  expect(page).toContain('46 records, 26 plotted.');
  expect(page).toContain('Hybrid or free-standing riser · 0 rows · 0 plotted');
  expect(page).toContain('Hybrid risers have no open record here.');
  expect(page).not.toMatch(/<g data-kind="(?:scr-unknown|ttr-unknown|hybrid|pip)"/);
});

test('a nominal wall that closes the bore is refused before allowance deductions', () => {
  expect(E.validate({ ...E.DEFAULTS, od_m: 0.1, wall_mm: 50 })).toContain('The diameter must exceed twice the wall.');
});

test('each worked component index agrees with its local Deckhand call at the printed loads', () => {
  const examples = [...page.matchAll(/<p class="example" ([^>]+)>(.*?)<\/p>/g)];
  expect(examples).toHaveLength(7);
  const checks = {
    scr: ['burst', 'collapse', 'combined'], pip: ['collapse'], single: ['burst', 'collapse', 'combined'],
    dual: ['burst', 'combined'], marine: ['burst', 'collapse'], surface: ['burst', 'combined'], hybrid: ['collapse'],
  };
  for (const [, attributes, text] of examples) {
    const e = Object.fromEntries([...attributes.matchAll(/data-(\w+)="([^"]+)"/g)].map(([, k, v]) => [k, v]));
    const section = { outside_diameter_m: Number(e.od) / 1000, wall_thickness_m: (Number(e.wall) - 1) / 1000, smys_mpa: 448.16 };
    const inputs = {
      burst: { smts_mpa: 530.9, net_internal_pressure_mpa: Number(e.pressure), pressure_type: 'design_pressure', burst_design_factor: 0.75 },
      collapse: { water_depth_m: Number(e.depth), youngs_modulus_mpa: 207000, poisson_ratio: 0.3, manufacturing: 'seamless' },
      combined: { smts_mpa: 530.9, internal_pressure_mpa: Number(e.pressure), external_pressure_mpa: 0,
        effective_tension_kn: Number(e.tension), load_condition: 'operational' },
    };
    for (const key of checks[e.example]) {
      const { result } = tools[key].compute({ ...section, ...inputs[key] });
      const name = { burst: 'burst', collapse: 'empty collapse', combined: 'pressure with tension' }[key];
      expect(text).toContain(name + ' ' + result.utilisation.toFixed(3));
    }
  }
});

test('the page has one short factual title in every title field, the breadcrumb and the blog index', () => {
  const fields = [
    /<h1>([^<]*)<\/h1>/, /<title>([^<]*)<\/title>/, /property="og:title" content="([^"]*)"/,
    /name="twitter:title" content="([^"]*)"/, /"headline": "([^"]*)"/,
  ].map(re => (page.match(re) || [])[1]);
  for (const t of fields) expect(t).toBe('Riser casing wall for burst, collapse and tension');
  expect(page).toMatch(/"name": "Riser casing wall",\s*"item": "https:\/\/www\.aceengineer\.com\/blog\/riser-wall/);
  const index = fs.readFileSync(path.join(root, 'content/blog/index.html'), 'utf8');
  expect(index).toContain('<a href="riser-wall-thickness-pressure-and-tension.html">Riser casing wall for burst, collapse and tension</a>');
  for (const h of page.match(/<h2 id="[^"]+">[^<]*<\/h2>/g)) expect(h).not.toContain('?');
});
