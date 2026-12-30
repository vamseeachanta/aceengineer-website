/**
 * API RP 2A, BS 7608 and Eurocode 3 curves of calculators/fatigue-sn-curve.html.
 * The DNV-RP-C203 set is tested in fatigue-sn-dnv-curves.test.js.
 *
 * Expected values come from the standards' definitions, worked here by hand:
 *   BS 7608:2014+A1:2015 Table 18: class D design constant C2 = 1.52e12, m = 3,
 *     so N(100 MPa) = 1.52e12 / 100^3 = 1.52e6. The design curve is the mean
 *     curve minus two standard deviations.
 *   EN 1993-1-9: the detail category is the stress range at 2e6 cycles.
 *   API RP 2A-WSD 21st edition, Table 5.5.1-1, curve WJ: log a = 12.48, m = 3
 *     to 1e7 cycles, then log a = 16.13, m = 5.
 *
 * @jest-environment node
 */

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const PAGE = path.join(ROOT, 'content/calculators/fatigue-sn-curve.html');
const ENGINES = ['assets/js/dnv-c203-sn-engine.js', 'assets/js/sn-design-curves-engine.js'];
// The page checks its inputs with the shared helper (PRO-124) before it computes.
const PAGE_SCRIPTS = ['assets/js/calculator-inputs.js', ...ENGINES];
const engine = require(path.join(ROOT, 'assets/js/sn-design-curves-engine.js'));
const html = fs.readFileSync(PAGE, 'utf8');
const N = (set, cls, env, S) => engine.allowableCycles(set, cls, env, S).N;

// Table 18 mean curve log a, standard deviation of log N, and slope.
const BS_MEAN = {
  B: [15.3697, 0.1821, 4], C: [14.0342, 0.2041, 3.5], D: [12.6007, 0.2095, 3], E: [12.5169, 0.2509, 3],
  F: [12.2370, 0.2183, 3], F2: [12.0900, 0.2279, 3], G: [11.7525, 0.1793, 3],
};

describe('BS 7608 design curves', () => {
  test('class D in air at 100 MPa is 1.52e6 cycles', () => {
    expect(N('bs7608', 'D', 'air', 100) / 1.52e6).toBeCloseTo(1, 3);
  });

  test.each(Object.entries(BS_MEAN))('class %s is the mean curve minus two standard deviations', (cls, [mean, sd, m]) => {
    const p = engine.curveParams('bs7608', cls, 'air');
    expect(p.m1).toBe(m);
    expect(Math.abs(p.log_a1 - (mean - 2 * sd))).toBeLessThan(0.0005);
  });

  test('class W1: log a 10.9699, m = 3', () => {
    expect(engine.curveParams('bs7608', 'W1', 'air')).toMatchObject({ m1: 3, log_a1: 10.9699 });
  });

  test.each(engine.CLASSES.bs7608)('class %s: free corrosion divides life by 3, cathodic protection by 2.5', (cls) => {
    // Class B is downgraded to class C in free corrosion (clause 16.3.4), so
    // its free-corrosion life is the class C life divided by 3.
    const fcBase = cls === 'B' ? 'C' : cls;
    for (const S of [20, 100, 300]) {
      expect(N('bs7608', fcBase, 'air', S) / N('bs7608', cls, 'seawater_fc', S)).toBeCloseTo(3, 9);
      expect(N('bs7608', cls, 'air', S) / N('bs7608', cls, 'seawater_cp', S)).toBeCloseTo(2.5, 9);
    }
  });

  test('class B free corrosion takes the class C curve: 1,409,544 cycles at 100 MPa (digitalmodel PR #5231)', () => {
    // Table 20 gives C2 = 1.41e13, m = 3.5 for class B in free corrosion;
    // digitalmodel tests/fatigue/test_bs7608_sn_values.py pins log a 13.14908
    // and 1,409,544 cycles at 100 MPa.
    expect(engine.curveParams('bs7608', 'B', 'seawater_fc')).toMatchObject({ m1: 3.5 });
    expect(engine.curveParams('bs7608', 'B', 'seawater_fc').log_a1).toBeCloseTo(13.14908, 5);
    expect(N('bs7608', 'B', 'seawater_fc', 100) / 1409544).toBeCloseTo(1, 6);
    expect(N('bs7608', 'B', 'seawater_fc', 100) / (1.41e13 / 100 ** 3.5)).toBeCloseTo(1, 2);
  });

  test('class D free corrosion constant is 5.07e11 (Table 20)', () => {
    expect(10 ** engine.curveParams('bs7608', 'D', 'seawater_fc').log_a1 / 5.07e11).toBeCloseTo(1, 2);
  });
});

describe('Eurocode 3 detail categories', () => {
  test('category 71: log a 11.855, 2e6 cycles at 71 MPa', () => {
    expect(engine.curveParams('eurocode', '71', 'air').log_a1).toBeCloseTo(11.855, 3);
    expect(N('eurocode', '71', 'air', 71) / 2e6).toBeCloseTo(1, 9);
  });

  test.each(engine.CLASSES.eurocode)('category %s: 2e6 cycles at the category, knee at 5e6, cut-off at 1e8', (cat) => {
    const p = engine.curveParams('eurocode', cat, 'air');
    expect(N('eurocode', cat, 'air', Number(cat)) / 2e6).toBeCloseTo(1, 9);
    expect(p.switch_stress / Number(cat)).toBeCloseTo((2 / 5) ** (1 / 3), 9);
    expect(N('eurocode', cat, 'air', p.switch_stress * 0.999999) / 5e6).toBeCloseTo(1, 4);
    expect(p.cutoff_stress / p.switch_stress).toBeCloseTo((5 / 100) ** (1 / 5), 9);
    expect(N('eurocode', cat, 'air', p.cutoff_stress) / 1e8).toBeCloseTo(1, 9);
  });

  test('has no seawater curve', () => {
    expect(engine.environments('eurocode')).toEqual(['air']);
    expect(() => engine.curveParams('eurocode', '71', 'seawater_cp')).toThrow();
    expect(() => engine.curveParams('eurocode', '71', 'seawater_fc')).toThrow();
  });
});

describe('API RP 2A curve WJ', () => {
  test('air: 3.02e6 cycles at 100 MPa and 4.32e7 at 50 MPa', () => {
    expect(N('api', 'WJ', 'air', 100) / 10 ** (12.48 - 6)).toBeCloseTo(1, 9);
    expect(N('api', 'WJ', 'air', 50) / 10 ** (16.13 - 5 * Math.log10(50))).toBeCloseTo(1, 9);
    expect(engine.curveParams('api', 'WJ', 'air').switch_stress).toBeCloseTo(67.09, 2);
  });

  test('cathodic protection halves the m = 3 life and keeps the m = 5 line', () => {
    expect(N('api', 'WJ', 'air', 100) / N('api', 'WJ', 'seawater_cp', 100)).toBeCloseTo(2, 9);
    expect(N('api', 'WJ', 'seawater_cp', 50)).toBe(N('api', 'WJ', 'air', 50));
    const p = engine.curveParams('api', 'WJ', 'seawater_cp');
    const at = p.switch_stress;
    expect(p.log_a1 - 3 * Math.log10(at)).toBeCloseTo(p.log_a2 - 5 * Math.log10(at), 9);
  });

  test('free corrosion: m = 3 life divided by 3 at every stress range', () => {
    for (const S of [20, 50, 100]) {
      expect((10 ** 12.48 / S ** 3) / N('api', 'WJ', 'seawater_fc', S)).toBeCloseTo(3, 9);
    }
  });

  test('curves with no held source are not offered', () => {
    expect(engine.CLASSES.api).toEqual(['WJ']);
  });
});

test('rejects unknown input', () => {
  expect(() => N('bs7608', 'W', 'air', 100)).toThrow();
  expect(() => N('iiw', '71', 'air', 100)).toThrow();
  expect(() => N('bs7608', 'D', 'air', 0)).toThrow();
  expect(() => N('bs7608', 'D', 'air', NaN)).toThrow();
});

describe('page', () => {
  function load() {
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/gi, ''), { runScripts: 'outside-only' });
    const w = dom.window;
    w.gtag = () => {};
    w.Plotly = { newPlot: (id, traces) => { w.__traces = traces; } };
    for (const file of PAGE_SCRIPTS) w.eval(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n;\n');
    w.eval(`${inline}\n;window.__snCurves = snCurves;`);
    return w;
  }
  const el = (w, id) => w.document.getElementById(id);
  function choose(w, standard) {
    el(w, 'standard').value = standard;
    w.updateCurveOptions();
  }

  test('loads the engine and holds no curve values of its own', () => {
    expect(html).toContain('<script src="{{ rootPath }}assets/js/sn-design-curves-engine.js"></script>');
    expect(html).not.toMatch(/log_a_(air|sw)/);
    const w = load();
    for (const set of ['api', 'bs7608', 'eurocode']) {
      expect(Object.keys(w.__snCurves[set].curves).sort()).toEqual([...engine.CLASSES[set]].sort());
    }
  });

  test.each([
    ['bs7608', 'D', 'air', '1.52 x 10^6'],
    ['bs7608', 'D', 'seawater_fc', '506.62 x 10^3'],
    ['eurocode', '71', 'air', '715.82 x 10^3'],
    ['api', 'WJ', 'air', '3.02 x 10^6'],
  ])('%s %s %s at 100 MPa shows %s, and the chart follows the engine', (set, cls, env, shown) => {
    const w = load();
    choose(w, set);
    el(w, 'curve').value = cls;
    el(w, 'environment').value = env;
    w.calculateFatigue();
    expect(el(w, 'result-content').querySelector('.result-value').textContent).toBe(shown);
    const [line, point] = w.__traces;
    expect(line.x.length).toBeGreaterThan(10);
    line.x.forEach((n, i) => expect(n / N(set, cls, env, line.y[i])).toBeCloseTo(1, 9));
    expect(point.x[0] / N(set, cls, env, 100)).toBeCloseTo(1, 9);
  });

  test('BS 7608 distinguishes the high-stress reduction from the assumed extension', () => {
    const w = load();
    choose(w, 'bs7608');
    const info = el(w, 'curve-info').textContent;
    expect(info).toMatch(/cathodic protection[^.]*high stress ranges[^.]*2\.5/i);
    expect(info).toMatch(/assumes[^.]*2\.5 at all stress ranges/i);
    expect(N('bs7608', 'D', 'seawater_cp', 60)).toBeCloseTo(2814532, 0);
  });

  test('API WJ identifies both free-corrosion choices as assumptions', () => {
    const w = load();
    choose(w, 'api');
    expect(el(w, 'curve-info').textContent).toMatch(/free corrosion[^.]*assumes[^.]*single slope of m = 3[^.]*divides[^.]*by 3/i);
    expect(N('api', 'WJ', 'seawater_fc', 100)).toBeCloseTo(1006651, 0);
  });

  test('BS 7608 flags the unverified thickness clause and the omitted correction', () => {
    const w = load();
    choose(w, 'bs7608');
    const info = el(w, 'curve-info').textContent;
    expect(info).toMatch(/no thickness correction/i);
    expect(info).toMatch(/clause 16\.3\.2 \(assumed\)/i);
  });

  test('a BS 7608 class D case that passed on the mean curve now fails', () => {
    const w = load();
    choose(w, 'bs7608');
    el(w, 'curve').value = 'D';
    el(w, 'cycles').value = '2000000';
    w.calculateFatigue();
    expect(el(w, 'result-content').textContent).toMatch(/Status:\s*FAIL/);
  });

  // PRO-141: below 1e4 cycles the page gives the number with a warning and no verdict, as sn_fatigue_life does.
  // BS 7608 Table 18 class W1 in air: log N = 10.9699 - 3 log 500 = 2.8730, N = 746.4 cycles (hand).
  test('BS 7608 W1 at 500 MPa: 746 cycles with the curve-range warning and no PASS', () => {
    const w = load();
    choose(w, 'bs7608');
    el(w, 'curve').value = 'W1';
    el(w, 'stress_range').value = '500';
    el(w, 'cycles').value = '10';
    w.calculateFatigue();
    const text = el(w, 'result-content').textContent;
    expect(N('bs7608', 'W1', 'air', 500)).toBeCloseTo(10 ** (10.9699 - 3 * Math.log10(500)), 6);
    expect(el(w, 'result-content').querySelector('.result-value').textContent).toBe('746');
    expect(text).toMatch(/Outside the S-N curve range/);
    expect(text).toMatch(/Status:\s*NO VERDICT/);
    expect(text).not.toMatch(/Status:\s*PASS/);
  });

  test('at 100 MPa no curve-range warning is given', () => {
    const w = load();
    choose(w, 'bs7608');
    el(w, 'curve').value = 'D';
    w.calculateFatigue();
    expect(el(w, 'result-content').textContent).not.toMatch(/Outside the S-N curve range/);
  });

  test('Eurocode 3 offers air only and says why; other sets restore seawater', () => {
    const w = load();
    const options = () => [...el(w, 'environment').options].map((o) => o.value);
    choose(w, 'bs7608');
    el(w, 'environment').value = 'seawater_cp';
    choose(w, 'eurocode');
    expect(options()).toEqual(['air']);
    expect(el(w, 'environment').value).toBe('air');
    expect(el(w, 'environment-note').textContent).toMatch(/no seawater curve/);
    choose(w, 'api');
    expect(options()).toEqual(['air', 'seawater_cp', 'seawater_fc']);
    expect(el(w, 'environment-note').textContent).toBe('');
  });

  test('the dated correction note asks for reruns', () => {
    const note = el(load(), 'correction-note').textContent;
    expect(note).toMatch(/19 December 2026/);
    expect(note).toMatch(/BS 7608 and Eurocode 3 should be rerun/);
  });

  test('the calculator index states the number of curve classes on the page', () => {
    const w = load();
    const count = Object.values(w.__snCurves).reduce((n, s) => n + Object.keys(s.curves).length, 0);
    const index = fs.readFileSync(path.join(ROOT, 'content/calculators/index.html'), 'utf8');
    expect(index.match(/using (\d+\+?) S-N curve classes/g)).toEqual(Array(2).fill(`using ${count} S-N curve classes`));
  });
});
