const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const dist = path.resolve(__dirname, '../../dist');
const slug = 'blog/pipeline-burst-pressure-api-rp-1111.html';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const table = JSON.parse(read('assets/data/line-pipe-walls-v2.json'));

async function article(data = table) {
  const dom = new JSDOM(read(slug), {
    url: 'https://www.aceengineer.com/' + slug,
    runScripts: 'outside-only',
  });
  const { window } = dom;
  const get = id => window.document.getElementById('wt-' + id);
  const choose = (id, value) => {
    get(id).value = value;
    get(id).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  window.fetch = jest.fn(async () => ({ ok: Boolean(data), json: async () => data }));
  const script = window.document.querySelector('script[src$="line-pipe-walls-v2.js"]');
  window.eval(read(new URL(script.src).pathname));
  await new Promise(resolve => setImmediate(resolve));
  expect(window.fetch).toHaveBeenCalledWith('https://www.aceengineer.com/assets/data/line-pipe-walls-v2.json');
  return { get, choose, window };
}

const findRow = (nps, grade, pressure, depth) => table.rows.find(row => row.nps === nps &&
  row.grade === grade && row.pressure_mpa === pressure && row.depth_m === depth);

// Independent restatements of the published equations (MPa, mm). DNV uses
// medium safety class with gamma_m = 1.15. DNV-OS-F101 (2013) Table 5-3 gives
// gamma_SC = 1.138 for pressure containment and 1.14 for the other limit states.
const GAMMA_SC_OTHER = 1.14;
const waterPressure = depth => 1025 * 9.81 * depth / 1e6;
function apiCollapse(D, t, smys, pe, fo = 0.70) {
  const pel = 2 * 207e3 * (t / D) ** 3 / (1 - 0.09);
  const py = 2 * smys * t / D;
  return pe / (fo * pel * py / Math.hypot(pel, py));
}
function dnvCollapse(D, t, smys, pe) {
  const t1 = 0.875 * t;
  const pel = 2 * 207e3 * (t1 / D) ** 3 / (1 - 0.09);
  const pp = 0.96 * smys * 2 * t1 / D;
  let lo = 0;
  let hi = Math.min(pel, pp);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const g = (mid - pel) * (mid ** 2 - pp ** 2) - mid * pel * pp * 0.005 * D / t1;
    if (g > 0) lo = mid; else hi = mid;
  }
  return pe * GAMMA_SC_OTHER * 1.15 / lo;
}
const dnvPropagation = (D, t, smys, pe) => pe * GAMMA_SC_OTHER * 1.15 / (35 * 0.96 * smys * (t / D) ** 2.5);

test('the built article loads the versioned asset and withholds the worked pipe recommendation', async () => {
  const { get, window } = await article();
  const html = read(slug);
  expect(html).not.toMatch(/line-pipe-walls\.(json|js)"/);
  expect(get('interactive').hidden).toBe(false);
  expect(['nps', 'grade', 'pressure', 'depth'].map(id => get(id).options.length)).toEqual([18, 10, 3, 3]);
  expect(get('answer').textContent).toMatch(/Governing check not established: DNV-ST-F101 propagation \(D\/t2 = 14\.21 outside 15 < D\/t2 < 45\)/);
  expect(get('answer').textContent).toMatch(/Buckle propagation under API RP 1111.*23\.009 mm.*No wall recommended.*SCH 120 \/ XXS at 25\.400 mm/);
  expect(get('answer').classList.contains('wt-incomplete')).toBe(true);
  expect(get('bars').querySelectorAll('.wt-fill')).toHaveLength(11);
  expect(get('bars').textContent).toContain('Out of range');
  expect(get('bars').querySelector('.wt-first')).toBeNull();
  expect(get('walls').rows).toHaveLength(11);
  expect(get('walls').querySelector('.wt-lightest')).toBeNull();
  expect(get('walls').rows[8].cells[3].textContent).toBe('0.590 †');
  expect(get('walls').rows[8].cells[6].textContent).toBe('Open †');
  expect(get('walls').rows[7].cells[6].textContent).toBe('Fail');
  expect(window.document.querySelector('#appendix').textContent).toMatch(/Reproduce the numbers/);
  window.close();
});

test('controls switch grade basis, governing state, ties and schedule availability', async () => {
  const { get, choose, window } = await article();
  choose('state', 'collapse');
  expect(get('walls').rows[4].cells[2].textContent).toBe('0.996');
  expect(get('walls').rows[4].cells[3].textContent).toBe('1.216');
  expect(get('walls').rows[4].cells[6].textContent).toBe('Fail');
  choose('grade', 'X65');
  expect(get('answer').textContent).toContain('22.970 mm');
  choose('depth', 500);
  expect(get('answer').textContent).toMatch(/Pressure containment under DNV-ST-F101 governs at 15\.357 mm.*SCH 80/);
  expect(get('walls').querySelector('.wt-lightest th').textContent).toBe('SCH 80');
  choose('grade', 'B');
  choose('nps', 36);
  expect(get('answer').textContent).toMatch(/ASME B31.4 and ASME B31.8.*No listed wall passes/);
  expect(get('bars').querySelector('.wt-first')).toBeNull();
  choose('depth', 10);
  choose('nps', 12);
  choose('grade', 'X80');
  expect(get('answer').textContent).toMatch(/Of the other checks, Pressure containment under DNV-ST-F101.*12\.807 mm.*lightest passing wall is SCH 60 at 14\.275 mm/);
  get('example').click();
  expect(get('answer').textContent).toContain('23.009 mm');
  expect(get('state').value).toBe('');
  window.close();
});

test('failed checks and a failed download cannot produce a schedule recommendation', async () => {
  const example = findRow(12, 'X65 (worked)', 30, 500);
  expect(example.lightest).toBe(6);
  // Shown as the default 1,500 m case: an error must suppress the existing recommendation.
  const row = { ...example, depth_m: 1500, governing: null,
    errors: [{ check: 1, wall_mm: 12.7, error: 'Failed check' }] };
  const failed = await article({ ...table, rows: [row] });
  expect(failed.get('answer').textContent).toMatch(/No wall selected.*API RP 1111.*Failed check/);
  expect(failed.get('walls').querySelector('.wt-lightest')).toBeNull();
  failed.window.close();
  const offline = await article(null);
  expect(offline.get('interactive').hidden).toBe(true);
  expect(offline.get('status').textContent).toContain('could not load');
  offline.window.close();
});

test('shipped utilisations match independent formulas and the corrected factors', () => {
  expect(table.basis).toEqual({ api_collapse_factor: 0.7, dnv_alpha_u: 0.96, dnv_collapse_wall: 't1',
    dnv_propagation_d_over_t2: [15, 45] });
  for (const [nps, grade, depth] of [[12, 'X65 (worked)', 1500], [10, 'X60', 500], [24, 'X52', 500], [6, 'B', 10]]) {
    const row = findRow(nps, grade, 30, depth);
    const { od_mm: D, walls } = table.pipes[nps];
    const smys = table.grades[grade].smys_mpa;
    const pe = waterPressure(depth);
    walls.forEach((wall, j) => {
      const t = wall.mm;
      expect(row.utilisation[1][j]).toBeCloseTo(apiCollapse(D, t, smys, pe), 6);
      expect(row.utilisation[7][j]).toBe(row.utilisation[1][j]);
      expect(row.utilisation[4][j] / dnvCollapse(D, t, smys, pe)).toBeCloseTo(1, 5);
      const inRange = D / t > 15 && D / t < 45;
      if (inRange) expect(row.utilisation[5][j]).toBeCloseTo(dnvPropagation(D, t, smys, pe), 6);
      else expect(row.utilisation[5][j]).toBeNull();
      expect(row.unsupported.some(u => u.check === 5 && u.wall_mm === t)).toBe(!inRange);
    });
  }
});

test('regressions: the previous false passes now fail or stay open', () => {
  // DNV propagation without alpha_U would give 0.973 for NPS 10 X60 SCH 60 at 500 m.
  const nps10 = findRow(10, 'X60', 30, 500);
  const j = table.pipes[10].walls.findIndex(wall => wall.mm === 12.7);
  expect(nps10.utilisation[5][j]).toBeCloseTo(1.013, 3);
  expect(nps10.utilisation[5][j] * 0.96).toBeCloseTo(0.973, 3);
  expect(nps10.passing[j]).toBe(false);
  // API collapse with 0.80, and DNV collapse on t2 with SMYS, passed the worked 12.7 mm wall.
  const worked = findRow(12, 'X65 (worked)', 30, 1500);
  const pe = waterPressure(1500);
  expect(worked.utilisation[1][4] / apiCollapse(323.85, 12.7, 448.16, pe, 0.80)).toBeCloseTo(0.80 / 0.70, 9);
  expect(worked.utilisation[4][4]).toBeGreaterThan(1.2);
  // The worked example sits outside the DNV propagation range: no recommendation.
  expect(worked.required_mm[5]).toBeNull();
  expect(worked.governing).toBeNull();
  expect(worked.lightest).toBeNull();
  expect(worked.passing).toEqual([...Array(8).fill(false), null, null, null]);
});

test('recommendations need every thinner wall to fail a check with a result', () => {
  for (const row of table.rows) {
    const verdicts = row.passing.map((_, j) => {
      const values = row.utilisation.map(u => u[j]);
      if (values.some(u => u !== null && u > 1)) return false;
      return values.includes(null) ? null : true;
    });
    expect(row.passing).toEqual(verdicts);
    const first = verdicts.findIndex(v => v !== false);
    expect(row.lightest).toBe(first >= 0 && verdicts[first] ? first : null);
    expect(row.unsupported.every(u => u.check === 5)).toBe(true);
  }
});

test('published case counts match the shipped grid', () => {
  expect(table.rows).toHaveLength(1620);
  expect(table.rows.filter(row => row.errors.length)).toEqual([]);
  const standard = table.rows.filter(row => row.grade !== 'X65 (worked)');
  expect(standard).toHaveLength(1458);
  const counts = table.depths_m.map(depth => {
    const rows = standard.filter(row => row.depth_m === depth);
    const states = rows.map(row => row.governing ? table.checks[row.governing[0]].state : 'open');
    const outcome = rows.map(row => row.lightest !== null ? 'pass'
      : row.passing.every(p => p === false) ? 'none' : 'open');
    return ['pressure', 'propagation', 'open'].map(s => states.filter(x => x === s).length)
      .concat(['pass', 'none', 'open'].map(s => outcome.filter(x => x === s).length));
  });
  expect(counts).toEqual([[0, 0, 486, 215, 103, 168], [144, 342, 0, 257, 162, 67], [0, 54, 432, 6, 162, 318]]);
  expect(standard.filter(row => row.governing_supported.some(i => table.checks[i].state === 'collapse'))).toEqual([]);
});

test('DNV collapse and propagation use gamma_SC = 1.14, not the containment 1.138', () => {
  // Worked pipe at 1,500 m: 15.083 / (16.263 / (1.14 x 1.15)) = 1.216; propagation 4.312.
  const worked = findRow(12, 'X65 (worked)', 30, 1500);
  expect(worked.utilisation[4][4]).toBeCloseTo(1.2159, 4);
  expect(worked.utilisation[5][4]).toBeCloseTo(4.3119, 4);
  expect(worked.required_mm[4]).toBeCloseTo(13.670, 3);
  expect(worked.unsupported.find(u => u.check === 5 && u.wall_mm === null).reason).toMatch(/D\/t2 = 14\.21 /);
  // Containment keeps 1.138: 33 / (35.305 / (1.138 x 1.15)) = 1.223.
  expect(worked.utilisation[3][4]).toBeCloseTo(1.22326, 5);
  // NPS 12 X42 at 500 m: SCH 80 (17.475 mm) gave 0.99832 at 1.138 and fails at 1.14.
  const sch80 = table.pipes[12].walls.findIndex(wall => wall.mm === 17.4752);
  for (const pressure of [5, 15]) {
    const row = findRow(12, 'X42', pressure, 500);
    expect(row.utilisation[5][sch80]).toBeCloseTo(0.99832 * GAMMA_SC_OTHER / 1.138, 5);
    expect(row.utilisation[5][sch80]).toBeGreaterThan(1);
    expect(row.required_mm[5]).toBeCloseTo(17.4757, 4);
    expect(row.passing[sch80]).toBe(false);
    expect(table.pipes[12].walls[row.lightest].labels).toEqual(['SCH 100']);
  }
  // The article's A.2 output and DNV text agree with the shipped data.
  const html = read(slug);
  const req = i => worked.required_mm[i].toFixed(3);
  expect(html).toContain(`collapse              u(12.700 mm) = ${worked.utilisation[4][4].toFixed(3)}  t_req = ${req(4)} mm`);
  expect(html).toContain(`propagation_buckling  u(12.700 mm) = ${worked.utilisation[5][4].toFixed(3)}  t_req = 22.786 mm`);
  expect(html).toContain('16.263 / (1.14 &times; 1.15) = 12.405 MPa');
  expect(html).not.toMatch(/1\.138 (&times;|×) 1\.15/);
});

test('round 3: theme class, the t2 collapse aside, the basis entry and unchecked clauses', () => {
  const html = read(slug);
  const doc = new JSDOM(html).window.document;
  expect(doc.body.classList.contains('theme-page')).toBe(true);
  // DNV collapse on t2 = 12.700 mm with SMYS (no alpha_U) at gamma_SC 1.14:
  // p_c = 23.300 MPa, u = 15.083 x 1.14 x 1.15 / 23.300 = 0.849 (0.847 was at 1.138).
  const pel = 2 * 207e3 * (12.7 / 323.85) ** 3 / (1 - 0.09);
  const pp = 448.16 * 2 * 12.7 / 323.85;
  let lo = 0;
  let hi = Math.min(pel, pp);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const g = (mid - pel) * (mid ** 2 - pp ** 2) - mid * pel * pp * 0.005 * 323.85 / 12.7;
    if (g > 0) lo = mid; else hi = mid;
  }
  const u = waterPressure(1500) * GAMMA_SC_OTHER * 1.15 / lo;
  expect(u).toBeCloseTo(0.84864, 5);
  expect(html).toContain(`would give ${u.toFixed(3)} at this wall`);
  // The basis entry holds four values; the sentence must not claim gamma_SC is among them.
  expect(Object.keys(table.basis).sort()).toEqual(['api_collapse_factor', 'dnv_alpha_u', 'dnv_collapse_wall', 'dnv_propagation_d_over_t2']);
  expect(html).not.toContain('The <code>basis</code> entry in the JSON records these values.');
  expect(html).toMatch(/<code>basis<\/code> entry in the JSON records four of these values.*does not record &gamma;<sub>SC<\/sub>/s);
  // Clauses that have not been checked against the edition text carry "(assumed)".
  const assumed = [...doc.querySelectorAll('.assumed')].map(el => el.closest('li, tr, p').textContent);
  for (const clause of [/4\.3\.2/, /− pe ≤ 0\.72 pb/, /24 SMYS/, /F = 0\.72/, /gross internal pressure/,
    /PSL 2/, /B36\.10M/, /DNV-ST-F101 \(2021\)/]) {
    expect([clause, assumed.some(text => clause.test(text))]).toEqual([clause, true]);
  }
  expect(doc.querySelector('#refs').closest('section').textContent).toMatch(/DNV-OS-F101.*October 2013.*D401.*D402.*D501.*Table 5-3/s);
});

test('round 4: edition label and the API 5L table citation', () => {
  const html = read(slug);
  const doc = new JSDOM(html).window.document;
  // digitalmodel labels 2015 as "5th Edition" (api_rp_1111.py EDITION_METADATA, since #5074).
  expect(html).not.toMatch(/fourth edition|4th edition/i);
  expect(html).toContain('The software labels it the fifth edition too.');
  // Reference [6]: the API 5L edition and table number are unconfirmed (paywalled).
  const ref6 = doc.querySelectorAll('#refs li, ol.refs li')[5];
  expect(ref6.textContent).toMatch(/46th edition, Table 7 \(assumed\)/);
  expect(ref6.querySelector('.assumed')).not.toBeNull();
});

test('capability release: worked case through two to five live tools, limits and continual improvement', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const worked = table.rows.find(r => r.grade === 'X65 (worked)' && r.nps === 12 && r.depth_m === 1500 && r.pressure_mpa === 30);
  const mm = i => worked.required_mm[i].toFixed(3);
  // The summary opens with the one-case answer: the pressure spread and the governing propagation wall.
  const lead = doc.querySelector('#summary').closest('section').querySelector('p').textContent;
  expect(lead).toContain(`between ${mm(0)} and ${mm(2)} mm`);
  expect(doc.querySelector('#summary').closest('section').textContent)
    .toContain(`API RP 1111 asks for ${mm(0)} mm, ASME B31.4 and B31.8 for ${mm(6)} mm and DNV-ST-F101 for ${mm(3)} mm`);
  // Table 4: the tool calls in order, each linked to its documentation.
  const calls = [...doc.querySelectorAll('#s7 ~ * caption, section caption')]
    .find(c => /^Table 4\./.test(c.textContent)).closest('table').querySelectorAll('tbody tr');
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect(calls.length).toBeLessThanOrEqual(5);
  for (const row of calls) {
    expect(row.querySelector('a').href).toMatch(/docs\/mcp\/tools\/[a-z_]+\.md$/);
  }
  expect(calls[0].textContent).toContain(`utilisation ${worked.utilisation[0][4].toFixed(3)}`);
  expect(calls[1].textContent).toContain(`ratio ${worked.utilisation[3][4].toFixed(3)}`);
  expect(calls[3].textContent).toContain(`ratio ${worked.utilisation[2][4].toFixed(3)}`);
  // Table 5 names a limit for every tool of Table 4, and the article ends with Continual improvement.
  const limits = doc.querySelector('#s10').closest('section').querySelectorAll('tbody tr');
  expect([...limits].map(r => r.querySelector('code').textContent))
    .toEqual([...calls].map(r => r.querySelector('code').textContent));
  expect(doc.querySelector('#s11').textContent).toBe('11. Continual improvement');
  expect(doc.body.textContent).not.toMatch(/mooring|tug|fender|berth/i);
});

test('round 5: DNV collapse live tool, X65 strength source, unique ids, word count', () => {
  const html = read(slug);
  const doc = new JSDOM(html).window.document;
  const text = sel => doc.querySelector(sel).closest('section').textContent.replace(/\s+/g, ' ');
  // ovality_collapse (a port of digitalmodel dnv_collapse_pressure) gives the unfactored DNV collapse
  // pressure on t1: 16.263 MPa; 16.263 / (1.14 x 1.15) = 12.405 MPa; 15.083 / 12.405 = 1.216.
  expect(html).not.toMatch(/No live tool gives them yet/);
  const s7 = text('#s7');
  expect(s7).toMatch(/DNV pressure containment check and the unfactored DNV collapse pressure/);
  expect(s7).toMatch(/ovality_collapse.*p\s*c = 16\.263 MPa.*16\.263 \/ \(1\.14 × 1\.15\) = 12\.405 MPa.*1\.216/);
  expect(s7).toMatch(/Only the DNV propagation result/);
  expect(s7).toMatch(/A ratio shown as 1\.000 is not a pass/);
  expect(doc.querySelector('#s7').closest('section').querySelector('a[href$="/ovality_collapse.md"]')).not.toBeNull();
  expect(text('#s11')).toMatch(/DNV propagation buckling tool/);
  expect(text('#s11')).not.toMatch(/system collapse with ovality/);
  // The 448.16 / 530.9 MPa pair is not cited to API 5L [6]; the catalogue X65 minimums are.
  const bullet = [...doc.querySelectorAll('#s7-1 + ul li')].find(li => /448\.16/.test(li.textContent));
  expect(bullet.textContent).toMatch(/strengths of the original example \(assumed\)\. The catalogue X65 minimums are 450 and 535 MPa \[6\]\./);
  expect(bullet.textContent.split('[6]')[0]).not.toMatch(/448\.16 MPa.*\[6\]/);
  // Every id is unique, so #s7 and #a2 land on their own headings.
  const ids = [...doc.querySelectorAll('[id]')].map(el => el.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  expect(doc.getElementById('a2').textContent).toBe('A.2 Worked pipe');
  // wordCount in JSON-LD matches the article text without scripts, styles and code blocks.
  const node = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .flatMap(el => { const ld = JSON.parse(el.textContent); return [].concat(ld['@graph'] || ld); })
    .find(n => n.wordCount);
  const art = doc.querySelector('article').cloneNode(true);
  art.querySelectorAll('script, style, pre').forEach(el => el.remove());
  expect(Number(node.wordCount)).toBe(art.textContent.split(/\s+/).filter(Boolean).length);
});
