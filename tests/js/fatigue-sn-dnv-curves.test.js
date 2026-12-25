/**
 * DNV-RP-C203 S-N curves used by the public fatigue calculators.
 *
 * The comparator is the standard's tables, not the calculators themselves.
 * Reference edition: DNV-RP-C203, October 2011, Table 2-1 (in air),
 * Table 2-2 (seawater with cathodic protection) and Table 2-3 (seawater,
 * free corrosion). For the air and cathodic-protection curves of the classes
 * checked here the values are the same in the 2021 edition the calculators
 * are labelled with. Only the classes the calculators already list are
 * checked; no class is added.
 *
 * What is checked:
 *   - air and CP curves are bilinear: m1, log a1 up to the knee, then
 *     m2 = 5 and log a2; the knee is 1e7 cycles in air and 1e6 with CP;
 *   - free-corrosion curves are single slope, m = 3, with their own
 *     intercepts (not the CP intercept minus 0.3);
 *   - computed lives on both segments at representative stress ranges;
 *   - the low-cycle cap: below 1e5 cycles the allowable curve is capped at
 *     the B1 curve of the same environment (air: section 2.4.4; CP: 2.4.5);
 *     no cap is stated for free corrosion.
 *
 * The same engine is loaded by both calculators in content/calculators/.
 * The page tests run each source page's own script against the engine.
 *
 * @jest-environment node
 */

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const ENGINE_PATH = path.join(ROOT, 'assets/js/dnv-c203-sn-engine.js');
const engine = require(ENGINE_PATH);

const SN_PAGES = [
  'content/calculators/fatigue-sn-curve.html',
];
const LIFE_PAGES = [
  'content/calculators/fatigue-life-calculator.html',
];

// Reference values, 2011 edition. Air and CP: [m1, log a1, m2, log a2].
// Free corrosion: log a (m = 3, single slope).
const AIR = {
  B1: [4.0, 15.117, 5.0, 17.146],
  B2: [4.0, 14.885, 5.0, 16.856],
  C: [3.0, 12.592, 5.0, 16.320],
  C1: [3.0, 12.449, 5.0, 16.081],
  C2: [3.0, 12.301, 5.0, 15.835],
  D: [3.0, 12.164, 5.0, 15.606],
  E: [3.0, 12.010, 5.0, 15.350],
  F: [3.0, 11.855, 5.0, 15.091],
  F1: [3.0, 11.699, 5.0, 14.832],
  F3: [3.0, 11.546, 5.0, 14.576],
  G: [3.0, 11.398, 5.0, 14.330],
  W1: [3.0, 11.261, 5.0, 14.101],
  W2: [3.0, 11.107, 5.0, 13.845],
  W3: [3.0, 10.970, 5.0, 13.617],
  T: [3.0, 12.164, 5.0, 15.606],
};
const CP = {
  B1: [4.0, 14.917, 5.0, 17.146],
  B2: [4.0, 14.685, 5.0, 16.856],
  C: [3.0, 12.192, 5.0, 16.320],
  C1: [3.0, 12.049, 5.0, 16.081],
  C2: [3.0, 11.901, 5.0, 15.835],
  D: [3.0, 11.764, 5.0, 15.606],
  E: [3.0, 11.610, 5.0, 15.350],
  F: [3.0, 11.455, 5.0, 15.091],
  F1: [3.0, 11.299, 5.0, 14.832],
  F3: [3.0, 11.146, 5.0, 14.576],
  G: [3.0, 10.998, 5.0, 14.330],
  W1: [3.0, 10.861, 5.0, 14.101],
  W2: [3.0, 10.707, 5.0, 13.845],
  W3: [3.0, 10.570, 5.0, 13.617],
  T: [3.0, 11.764, 5.0, 15.606],
};
const FC = {
  B1: 12.436,
  B2: 12.262,
  C: 12.115,
  C1: 11.972,
  C2: 11.824,
  D: 11.687,
  E: 11.533,
  F: 11.378,
  F1: 11.222,
  F3: 11.068,
  G: 10.921,
  W1: 10.784,
  W2: 10.630,
  W3: 10.493,
  T: 11.687,
};
const KNEE = { air: 1e7, seawater_cp: 1e6 };
const CLASSES = Object.keys(AIR);

// Independent reference implementation of the curve, used for grid checks.
function refLogN(cls, env, S) {
  const logS = Math.log10(S);
  if (env === 'free_corrosion') return FC[cls] - 3.0 * logS;
  const [m1, a1, m2, a2] = (env === 'air' ? AIR : CP)[cls];
  const logN1 = a1 - m1 * logS;
  const logN = logN1 <= Math.log10(KNEE[env]) ? logN1 : a2 - m2 * logS;
  if (logN < 5) {
    const [bm1, ba1] = (env === 'air' ? AIR : CP).B1;
    return Math.min(logN, ba1 - bm1 * logS);
  }
  return logN;
}

describe('engine: curve parameters', () => {
  test('lists exactly the classes the calculators list, and no others', () => {
    expect(Object.keys(engine.CURVES).sort()).toEqual([...CLASSES].sort());
  });

  test('names the reference edition', () => {
    expect(engine.REFERENCE).toMatch(/DNV-RP-C203/);
    expect(engine.REFERENCE).toMatch(/2011/);
  });

  describe.each([
    ['air', AIR],
    ['seawater_cp', CP],
  ])('%s: bilinear curves', (env, table) => {
    test.each(CLASSES)('class %s: m1, log a1, m2, log a2 and knee', (cls) => {
      const p = engine.curveParams(cls, env);
      const [m1, a1, m2, a2] = table[cls];
      expect(p.m1).toBe(m1);
      expect(p.log_a1).toBeCloseTo(a1, 3);
      expect(p.m2).toBe(m2);
      expect(p.log_a2).toBeCloseTo(a2, 3);
      expect(p.knee_cycles).toBe(KNEE[env]);
    });

    test.each(CLASSES)('class %s: the two segments meet at the knee', (cls) => {
      const p = engine.curveParams(cls, env);
      const logKnee = Math.log10(p.knee_cycles);
      const logS1 = (p.log_a1 - logKnee) / p.m1;
      const logS2 = (p.log_a2 - logKnee) / p.m2;
      expect(Math.abs(logS1 - logS2)).toBeLessThan(0.002);
    });
  });

  describe('free corrosion: single slope (Table 2-3)', () => {
    test.each(CLASSES)('class %s: m = 3 and its own log a, no second segment', (cls) => {
      const p = engine.curveParams(cls, 'free_corrosion');
      expect(p.m1).toBe(3.0);
      expect(p.log_a1).toBeCloseTo(FC[cls], 3);
      expect(p.m2).toBeNull();
      expect(p.log_a2).toBeNull();
      expect(p.knee_cycles).toBeNull();
    });

    test.each(CLASSES)('class %s: not derived as CP log a minus 0.3', (cls) => {
      const p = engine.curveParams(cls, 'free_corrosion');
      expect(p.log_a1).not.toBeCloseTo(CP[cls][1] - 0.3, 3);
    });

    test('page environment names map to free corrosion', () => {
      expect(engine.curveParams('D', 'seawater_fc')).toEqual(engine.curveParams('D', 'free_corrosion'));
      expect(engine.curveParams('D', 'seawater_free')).toEqual(engine.curveParams('D', 'free_corrosion'));
    });
  });

  test('rejects an unknown class or environment', () => {
    expect(() => engine.curveParams('X', 'air')).toThrow();
    expect(() => engine.curveParams('D', 'fresh_water')).toThrow();
  });
});

describe('engine: computed lives', () => {
  // Expected values are hand-computed from the reference table:
  // N = 10^(log a - m log S) on the governing segment.
  test.each([
    // class, environment, S (MPa), expected N, segment
    ['D', 'air', 100, 10 ** (12.164 - 3 * 2), 1],
    ['D', 'air', 30, 10 ** (15.606 - 5 * Math.log10(30)), 2],
    ['B1', 'air', 150, 10 ** (15.117 - 4 * Math.log10(150)), 1],
    ['B1', 'air', 80, 10 ** (17.146 - 5 * Math.log10(80)), 2],
    ['T', 'seawater_cp', 100, 10 ** (11.764 - 3 * 2), 1],
    ['T', 'seawater_cp', 40, 10 ** (15.606 - 5 * Math.log10(40)), 2],
    ['F3', 'seawater_cp', 20, 10 ** (14.576 - 5 * Math.log10(20)), 2],
    ['D', 'free_corrosion', 100, 10 ** (11.687 - 3 * 2), 1],
    ['D', 'free_corrosion', 20, 10 ** (11.687 - 3 * Math.log10(20)), 1],
    ['B1', 'free_corrosion', 200, 10 ** (12.436 - 3 * Math.log10(200)), 1],
  ])('%s %s at %d MPa', (cls, env, S, expected, segment) => {
    const r = engine.allowableCycles(cls, env, S);
    expect(r.N / expected).toBeCloseTo(1, 9);
    expect(r.segment).toBe(segment);
    expect(r.capped).toBe(false);
  });

  test('T curve with CP at 40 MPa is about 39.4e6 cycles, not 9.1e6 single-slope', () => {
    const r = engine.allowableCycles('T', 'seawater_cp', 40);
    expect(r.N).toBeGreaterThan(39.0e6);
    expect(r.N).toBeLessThan(39.8e6);
  });

  test('D curve free corrosion at 100 MPa uses log a 11.687, not 11.464', () => {
    const r = engine.allowableCycles('D', 'free_corrosion', 100);
    expect(r.logN).toBeCloseTo(5.687, 6);
  });

  test.each(['air', 'seawater_cp', 'free_corrosion'])(
    '%s: every class matches the reference over 5 to 1000 MPa',
    (env) => {
      for (const cls of CLASSES) {
        for (let S = 5; S <= 1000; S *= 1.07) {
          expect(engine.allowableCycles(cls, env, S).logN).toBeCloseTo(refLogN(cls, env, S), 9);
        }
      }
    },
  );

  test('rejects a non-positive or non-finite stress range', () => {
    expect(() => engine.allowableCycles('D', 'air', 0)).toThrow();
    expect(() => engine.allowableCycles('D', 'air', -5)).toThrow();
    expect(() => engine.allowableCycles('D', 'air', NaN)).toThrow();
  });
});

describe('engine: low-cycle cap at the B1 curve below 1e5 cycles', () => {
  test('air: C at 400 MPa is capped at the air B1 curve (2.4.4)', () => {
    const r = engine.allowableCycles('C', 'air', 400);
    const b1 = 10 ** (15.117 - 4 * Math.log10(400));
    expect(r.capped).toBe(true);
    expect(r.N / b1).toBeCloseTo(1, 9);
    expect(r.N).toBeLessThan(10 ** (12.592 - 3 * Math.log10(400)));
  });

  test('CP: C at 600 MPa is capped at the CP B1 curve (2.4.5), not the air B1 curve', () => {
    const r = engine.allowableCycles('C', 'seawater_cp', 600);
    const b1cp = 10 ** (14.917 - 4 * Math.log10(600));
    expect(r.capped).toBe(true);
    expect(r.N / b1cp).toBeCloseTo(1, 9);
  });

  test('CP: C at 400 MPa is below its own curve cap; B1 gives more cycles, so no cap', () => {
    const r = engine.allowableCycles('C', 'seawater_cp', 400);
    expect(r.capped).toBe(false);
    expect(r.N / 10 ** (12.192 - 3 * Math.log10(400))).toBeCloseTo(1, 9);
  });

  test('air: no cap at or above 1e5 cycles, even where B1 is marginally lower', () => {
    // C in air at 335 MPa: own curve about 1.04e5 cycles, B1 marginally fewer.
    const r = engine.allowableCycles('C', 'air', 335);
    expect(r.N).toBeGreaterThanOrEqual(1e5);
    expect(r.capped).toBe(false);
    expect(r.N / 10 ** (12.592 - 3 * Math.log10(335))).toBeCloseTo(1, 9);
  });

  test('free corrosion: no cap is stated, so none is applied', () => {
    expect(engine.lowCycleCapCurve('free_corrosion')).toBeNull();
    expect(engine.lowCycleCapCurve('air')).toBe('B1');
    expect(engine.lowCycleCapCurve('seawater_cp')).toBe('B1');
    const r = engine.allowableCycles('C', 'free_corrosion', 800);
    expect(r.capped).toBe(false);
    expect(r.N / 10 ** (12.115 - 3 * Math.log10(800))).toBeCloseTo(1, 9);
  });

  test('the cap never raises a life', () => {
    for (const env of ['air', 'seawater_cp']) {
      for (const cls of CLASSES) {
        for (let S = 100; S <= 2000; S *= 1.1) {
          const r = engine.allowableCycles(cls, env, S);
          const [m1, a1, m2, a2] = (env === 'air' ? AIR : CP)[cls];
          const logS = Math.log10(S);
          const logN1 = a1 - m1 * logS;
          const own = logN1 <= Math.log10(KNEE[env]) ? logN1 : a2 - m2 * logS;
          expect(r.logN).toBeLessThanOrEqual(own + 1e-12);
        }
      }
    }
  });
});

// Thickness exponent k per class, DNV-RP-C203 (2011) Tables 2-1, 2-2, 2-3
// (the same k in all three environments). T: k = 0.25 for SCF <= 10 and
// 0.30 for SCF > 10. Section 2.4.3: t_ref = 25 mm for welded connections
// other than tubular joints, 32 mm for tubular joints (T curve); the
// correction applies only for t > t_ref.
const THICKNESS_K = {
  B1: 0, B2: 0,
  C: 0.15, C1: 0.15, C2: 0.15,
  D: 0.20, E: 0.20,
  F: 0.25, F1: 0.25, F3: 0.25, G: 0.25, W1: 0.25, W2: 0.25, W3: 0.25,
  T: 0.25,
};

describe('engine: thickness correction (section 2.4.3)', () => {
  test.each(CLASSES)('class %s: k and t_ref from the table', (cls) => {
    const r = engine.thicknessCorrection(cls, 60);
    expect(r.k).toBe(THICKNESS_K[cls]);
    expect(r.t_ref).toBe(cls === 'T' ? 32 : 25);
    expect(r.factor).toBeCloseTo((60 / r.t_ref) ** THICKNESS_K[cls], 12);
  });

  test('B1 and B2 (k = 0): no reduction at non-reference thicknesses', () => {
    for (const cls of ['B1', 'B2']) {
      for (const t of [26, 40, 50, 100]) {
        expect(engine.thicknessCorrection(cls, t).factor).toBe(1);
      }
    }
  });

  test('T curve: t_ref is 32 mm, so 32 mm gives no correction', () => {
    const r = engine.thicknessCorrection('T', 32);
    expect(r.t_ref).toBe(32);
    expect(r.factor).toBe(1);
  });

  test('T curve at 40 mm: (40/32)^0.25 for SCF <= 10', () => {
    expect(engine.thicknessCorrection('T', 40).factor).toBeCloseTo((40 / 32) ** 0.25, 12);
    expect(engine.thicknessCorrection('T', 40, 10).factor).toBeCloseTo((40 / 32) ** 0.25, 12);
  });

  test('T curve at 40 mm with SCF > 10: k = 0.30', () => {
    const r = engine.thicknessCorrection('T', 40, 12);
    expect(r.k).toBe(0.30);
    expect(r.factor).toBeCloseTo((40 / 32) ** 0.30, 12);
  });

  test('D (k = 0.20) at 50 mm: (50/25)^0.20, not (50/25)^0.25', () => {
    const r = engine.thicknessCorrection('D', 50);
    expect(r.k).toBe(0.20);
    expect(r.factor).toBeCloseTo(2 ** 0.20, 12);
    expect(r.factor).not.toBeCloseTo(2 ** 0.25, 6);
  });

  test('no correction at or below t_ref', () => {
    for (const cls of CLASSES) {
      expect(engine.thicknessCorrection(cls, 25).factor).toBe(1);
      expect(engine.thicknessCorrection(cls, 10).factor).toBe(1);
    }
  });

  test('rejects an unknown class or a non-positive thickness', () => {
    expect(() => engine.thicknessCorrection('X', 40)).toThrow();
    expect(() => engine.thicknessCorrection('D', 0)).toThrow();
    expect(() => engine.thicknessCorrection('D', NaN)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Pages: each page's own engine URL resolves to a real file.
// ---------------------------------------------------------------------------

// build.js renders content/<dir>/<page> to dist/<dir>/<page>, substituting
// {{ rootPath }} from the page's front matter, and copies assets/ to
// dist/assets/ (only CSS is filtered). A URL is resolved against the page's served
// directory, and dist/ maps back to the repository root.
// Parsed as HTML (scripts not run), so commented-out tags and data-src attributes are not
// elements with a src; only JavaScript script types count as executable dependencies.
function engineScriptSrcs(html) {
  const body = html.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const doc = new JSDOM(body).window.document;
  const jsTypes = new Set(['', 'text/javascript', 'application/javascript', 'module']);
  return [...doc.querySelectorAll('script[src]')]
    .filter((s) => jsTypes.has((s.getAttribute('type') || '').trim().toLowerCase()))
    .map((s) => s.getAttribute('src'))
    .filter((src) => src.includes('dnv-c203-sn-engine'));
}

function resolveServedFile(relPath, html, src) {
  let url = src;
  let servedDir = path.posix.dirname(relPath);
  if (relPath.startsWith('content/')) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(html);
    const rp = fm && /^rootPath:\s*"([^"]*)"\s*$/m.exec(fm[1]);
    url = url.replace(/\{\{\s*rootPath\s*\}\}/g, rp ? rp[1] : '');
    servedDir = path.posix.dirname(relPath.slice('content/'.length));
  }
  if (/[{}]/.test(url) || /^[a-z]+:|^\/\//i.test(url)) return null;
  const served = url.startsWith('/')
    ? path.posix.normalize(url.slice(1))
    : path.posix.normalize(path.posix.join(servedDir, url));
  if (served.startsWith('..')) return null;
  return path.join(ROOT, served);
}

describe('engineScriptSrcs only counts executable script tags', () => {
  const tag = '<script src="../assets/js/dnv-c203-sn-engine.js"></script>';
  test('a live tag is found', () => {
    expect(engineScriptSrcs(`<html><body>${tag}</body></html>`)).toHaveLength(1);
  });
  test('a commented-out tag is not a dependency', () => {
    expect(engineScriptSrcs(`<html><body><!-- ${tag} --></body></html>`)).toHaveLength(0);
  });
  test('a data-src attribute is not a dependency', () => {
    expect(engineScriptSrcs(
      '<html><body><script data-src="../assets/js/dnv-c203-sn-engine.js"></script></body></html>',
    )).toHaveLength(0);
  });
  test('a non-JavaScript type is not a dependency', () => {
    expect(engineScriptSrcs(
      '<html><body><script type="text/plain" src="../assets/js/dnv-c203-sn-engine.js"></script></body></html>',
    )).toHaveLength(0);
  });
});

describe.each([...SN_PAGES, ...LIFE_PAGES])('%s engine URL', (relPath) => {
  const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');

  test('every engine <script src> resolves to the engine file in the repo', () => {
    const srcs = engineScriptSrcs(html);
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) {
      const file = resolveServedFile(relPath, html, src);
      expect({ src, file }).toEqual({ src, file: ENGINE_PATH });
      expect(fs.existsSync(file)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Pages: each copy loads the engine and computes with it.
// ---------------------------------------------------------------------------

const ENGINE_SRC = fs.readFileSync(ENGINE_PATH, 'utf8');

function inlineScripts(html) {
  const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/.test(attrs) || /application\/ld\+json/.test(attrs)) continue;
    if (/gtag\('config'/.test(m[2])) continue; // analytics bootstrap
    out.push(m[2]);
  }
  return out;
}

function loadPage(relPath) {
  const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/gi, ''), {
    runScripts: 'outside-only',
  });
  const w = dom.window;
  w.gtag = () => {};
  w.Plotly = { newPlot: (id, traces) => { w.__traces = traces; } };
  w.alert = () => {};
  // The pages check their inputs with the shared helper (PRO-124) before they compute.
  w.eval(fs.readFileSync(path.join(ROOT, 'assets/js/calculator-inputs.js'), 'utf8'));
  w.eval(ENGINE_SRC);
  w.eval(fs.readFileSync(path.join(ROOT, 'assets/js/sn-design-curves-engine.js'), 'utf8'));
  // One evaluation, so the page's top-level const bindings are visible to the export line.
  w.eval(`${inlineScripts(html).join('\n;\n')}\n;window.__snCurves = typeof snCurves === 'undefined' ? undefined : snCurves;`);
  return { w, html };
}

describe.each([...SN_PAGES, ...LIFE_PAGES])('%s', (relPath) => {
  const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');

  test('loads the shared DNV-RP-C203 engine', () => {
    expect(html).toMatch(/<script[^>]+src="[^"]*assets\/js\/dnv-c203-sn-engine\.js"/);
  });

  test('carries no DNV curve parameters of its own (the engine is the single source)', () => {
    expect(html).not.toMatch(/seawater_free:\s*\{\s*loga1/);
    if (SN_PAGES.includes(relPath)) {
      const { w } = loadPage(relPath);
      for (const entry of Object.values(w.__snCurves.dnv.curves)) {
        expect(Object.keys(entry)).toEqual(['desc']);
      }
    }
  });

  test('lists only engine classes for DNV', () => {
    const { w } = loadPage(relPath);
    const listed = SN_PAGES.includes(relPath)
      ? Object.keys(w.__snCurves.dnv.curves)
      : Array.from(w.document.querySelectorAll('#snCurve option')).map((o) => o.value);
    expect(listed.sort()).toEqual([...CLASSES].sort());
  });
});

describe.each(SN_PAGES)('%s computes DNV lives with the engine', (relPath) => {
  function run(cls, env, S) {
    const { w } = loadPage(relPath);
    w.document.getElementById('standard').value = 'dnv';
    w.updateCurveOptions();
    w.document.getElementById('curve').value = cls;
    w.document.getElementById('environment').value = env;
    w.document.getElementById('stress_range').value = String(S);
    w.document.getElementById('scf').value = '1.0';
    w.document.getElementById('cycles').value = '1000000';
    w.calculateFatigue();
    return w;
  }

  test.each([
    ['T', 'seawater_cp', 40],
    ['D', 'air', 30],
    ['D', 'seawater_fc', 100],
    ['C', 'air', 400],
  ])('%s %s at %d MPa: damage uses the engine life', (cls, env, S) => {
    const w = run(cls, env, S);
    const expected = engine.allowableCycles(cls, env, S).N;
    const text = w.document.getElementById('result-content').textContent;
    const d = /Fatigue Damage \(D\):\s*([0-9.]+)/.exec(text);
    expect(d).not.toBeNull();
    expect(parseFloat(d[1])).toBeCloseTo(1e6 / expected, 4);
  });

  test('plotted DNV curve follows the engine on both segments', () => {
    const w = run('T', 'seawater_cp', 40);
    const trace = w.__traces[0];
    expect(trace.x.length).toBeGreaterThan(10);
    trace.x.forEach((N, i) => {
      expect(Math.log10(N)).toBeCloseTo(engine.allowableCycles('T', 'seawater_cp', trace.y[i]).logN, 9);
    });
  });
});

describe.each(LIFE_PAGES)('%s computes DNV lives with the engine', (relPath) => {
  test.each([
    ['T', 'seawater_cp', 40],
    ['D', 'air', 30],
    ['D', 'seawater_free', 100],
    ['B1', 'seawater_free', 200],
    ['C', 'air', 400],
  ])('%s %s at %d MPa (t = 25 mm)', (cls, env, S) => {
    const { w } = loadPage(relPath);
    w.document.getElementById('snCurve').value = cls;
    w.document.getElementById('environment').value = env;
    w.document.getElementById('stressRange').value = String(S);
    w.document.getElementById('thickness').value = '25';
    w.calculateFatigue();
    const logN = parseFloat(w.document.getElementById('logN').textContent);
    expect(logN).toBeCloseTo(engine.allowableCycles(cls, env, S).logN, 3);
  });

  function runLife(cls, env, S, t) {
    const { w } = loadPage(relPath);
    w.document.getElementById('snCurve').value = cls;
    w.document.getElementById('environment').value = env;
    w.document.getElementById('stressRange').value = String(S);
    w.document.getElementById('thickness').value = String(t);
    w.calculateFatigue();
    return {
      logN: parseFloat(w.document.getElementById('logN').textContent),
      factor: parseFloat(w.document.getElementById('thicknessFactor').textContent),
    };
  }

  test.each([
    // class, environment, S (MPa), t (mm), expected thickness factor
    ['T', 'seawater_cp', 40, 32, 1],
    ['T', 'seawater_cp', 40, 40, (40 / 32) ** 0.25],
    ['B1', 'air', 100, 50, 1],
    ['B2', 'seawater_cp', 100, 80, 1],
    ['D', 'air', 100, 50, 2 ** 0.20],
    ['E', 'seawater_free', 60, 40, (40 / 25) ** 0.20],
    ['C', 'air', 100, 50, 2 ** 0.15],
    ['F', 'air', 100, 50, 2 ** 0.25],
  ])('%s %s at %d MPa, t = %d mm: class-specific thickness correction', (cls, env, S, t, factor) => {
    const r = runLife(cls, env, S, t);
    expect(r.factor).toBeCloseTo(factor, 4);
    expect(r.logN).toBeCloseTo(engine.allowableCycles(cls, env, S * factor).logN, 3);
  });

  test('T with CP at 40 MPa and 32 mm is about 39.4e6 cycles (no correction at t_ref = 32 mm)', () => {
    const r = runLife('T', 'seawater_cp', 40, 32);
    expect(10 ** r.logN).toBeGreaterThan(39.0e6);
    expect(10 ** r.logN).toBeLessThan(39.8e6);
  });

  test('states the T-curve SCF assumption for the thickness exponent', () => {
    const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    expect(html).toMatch(/SCF\s*(&le;|<=|≤)\s*10/);
    expect(html).not.toMatch(/k = 0\.25 for t > 25mm/);
  });
});

// PRO-141: fewer than 1e4 cycles is outside the S-N curve range. The pages give the number from the curve
// formula with a warning and no PASS, as the MCP tool sn_fatigue_life does. Hand values from Table 2-1:
// class G in air at 400 MPa, log N = 11.398 - 3 log 400 = 3.5918, N = 3,907 cycles (above the knee stress
// 10^((11.398 - 7) / 3) = 29.2 MPa, so segment 1; the B1 curve gives 10^(15.117 - 4 log 400) = 5.1e4 cycles, more, so no cap).
describe('below 1e4 cycles: the number, a warning and no PASS', () => {
  test('engine: G in air at 400 MPa is 3,907 cycles and below the curve range', () => {
    const r = engine.allowableCycles('G', 'air', 400);
    expect(r.N / 10 ** (11.398 - 3 * Math.log10(400))).toBeCloseTo(1, 12);
    expect(Math.round(r.N)).toBe(3907);
    expect(r.capped).toBe(false);
    expect(r.below_curve_range).toBe(true);
  });

  test('engine: exactly 1e4 cycles is within the range, 1e-6 fewer is not', () => {
    const atLimit = s => engine.allowableCycles('D', 'air', 10 ** ((12.164 - 4) / 3) * s).below_curve_range;
    expect(atLimit(1)).toBe(false);
    expect(atLimit(1 + 1e-11)).toBe(false);
    expect(atLimit(1 + 1e-6)).toBe(true);
  });

  test.each(SN_PAGES)('%s: G at 400 MPa shows 3.91 x 10^3, the warning and NO VERDICT', (relPath) => {
    const { w } = loadPage(relPath);
    w.document.getElementById('standard').value = 'dnv';
    w.updateCurveOptions();
    w.document.getElementById('curve').value = 'G';
    w.document.getElementById('environment').value = 'air';
    w.document.getElementById('stress_range').value = '400';
    w.document.getElementById('scf').value = '1.0';
    w.document.getElementById('cycles').value = '10';
    w.calculateFatigue();
    const box = w.document.getElementById('result-content');
    expect(box.querySelector('.result-value').textContent).toBe('3.91 x 10^3');
    expect(box.textContent).toMatch(/Outside the S-N curve range: fewer than 10\^4 allowable cycles/);
    expect(box.textContent).toMatch(/Status:\s*NO VERDICT/);
    expect(box.textContent).not.toMatch(/Status:\s*PASS/);
  });

  test.each(LIFE_PAGES)('%s: G at 400 MPa shows 3.9 thousand cycles and the warning; 100 MPa shows none', (relPath) => {
    const { w } = loadPage(relPath);
    const runAt = S => {
      w.document.getElementById('snCurve').value = 'G';
      w.document.getElementById('environment').value = 'air';
      w.document.getElementById('stressRange').value = String(S);
      w.document.getElementById('thickness').value = '25';
      w.calculateFatigue();
      return w.document.getElementById('curveRangeWarning');
    };
    const warning = runAt(400);
    expect(w.document.getElementById('resultValue').textContent).toBe('3.9');
    expect(w.document.getElementById('resultUnit').textContent).toBe('thousand cycles');
    expect(warning.style.display).toBe('block');
    expect(warning.textContent).toMatch(/Outside the S-N curve range/);
    expect(runAt(100).style.display).toBe('none');
  });

  test.each(LIFE_PAGES)('%s: the comparison note states the shared behaviour, not the old refusal', (relPath) => {
    const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    expect(html).toMatch(/Below 10<sup>4<\/sup> cycles, outside the range of the curve, the page and the tool both give the number/);
    expect(html).not.toMatch(/The tool refuses a stress range with fewer than 10<sup>4<\/sup>/);
  });
});

describe('Governing welds worked examples', () => {
  const article = slug => new JSDOM(fs.readFileSync(path.join(ROOT, 'content/blog', slug + '.html'), 'utf8')).window.document;
  const wind = article('fatigue-of-welded-details-in-offshore-wind-foundations');
  const pile = article('governing-welds-in-monopiles-and-transition-pieces');
  // DNV-RP-C203 (2011), Eq. 3.1.1 and Table B-2, balanced axial load at 90 degrees.
  const offset = 1 + 3 * (7.5 - 0.1 * 50) / 50;
  const chord = 3.87 * 10 * 0.5 * 0.5 * (1.10 - 0.5 ** 1.8);
  const brace = 1 + 1.9 * 10 * 0.5 ** 0.5 * 0.5 ** 0.9 * (1.09 - 0.5 ** 1.7);

  test.each([
    ['girth weld', wind, 'table-2', 0, 'D', 50, offset, 80],
    ['chord saddle', wind, 'table-3', 0, 'T', 40, chord, 12],
    ['brace saddle', wind, 'table-3', 2, 'T', 20, brace, 12],
    ['short plate', pile, 'table-1', 0, 'F1', 50, 1, 60],
    ['long plate', pile, 'table-1', 2, 'F3', 50, 1, 60],
  ])('%s ranges, cycles and damage match the S-N calculator', (_, doc, table, start, cls, t, scf, range) => {
    const rows = doc.getElementById(table).tBodies[0].rows;
    const { factor } = engine.thicknessCorrection(cls, t, scf);
    let damage = 0;
    [50000, 1000000].forEach((n, i) => {
      const S = range / (i + 1) * scf * factor;
      const { m, N } = engine.allowableCycles(cls, 'seawater_cp', S);
      const cells = Array.from(rows[start + i].cells, cell => cell.textContent.replace(/,/g, ''));
      expect(cells.slice(-4)).toEqual([S.toFixed(2), String(m), N.toFixed(), (n / N).toFixed(5)]);
      damage += n / N;
    });
    expect(doc.querySelector('article').textContent).toContain(damage.toFixed(5));
  });
});
