/**
 * Worked numbers in the powering AI data centers article (r4, one 100 MW campus).
 *
 * Comparators: EIA, Assumptions to the Annual Energy Outlook 2026, Electricity
 * Market Module, Table 3 (2025 dollars); PJM 2020 to 2024 class average EFORd;
 * the inputs the article states. The arithmetic here is written apart from the
 * Deckhand tools and the digitalmodel engine: a binomial capacity outage table,
 * the capital recovery factor and the swing-equation step. Each check recomputes
 * a figure and looks for it in the page, so a changed input without a changed
 * figure fails here.
 *
 * @jest-environment node
 */

const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, '..', '..', 'content', 'blog',
  'powering-ai-data-centers-grid-gas-turbines-nuclear.html');
const html = fs.readFileSync(PAGE, 'utf8');
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// EIA AEO2026 EMM Table 3.
const CC = { fom: 16.23, vom: 3.49, heatRate: 6226 };
const AERO = { fom: 9.99, vom: 5.97, heatRate: 9447 };
const FC = { fom: 37.77, vom: 0.72, heatRate: 6469 };

const crf = (r, n) => (r * (1 + r) ** n) / ((1 + r) ** n - 1);
// USD per MWh at a capacity factor cf of the installed plant.
const lcoe = ({ capex, fom, vom, heatRate, gas, rate, cf, life = 20 }) =>
  (capex * crf(rate, life) + fom) / (8.76 * cf) + vom + (heatRate * gas) / 1000;

// 100 MW IT campus.
const PEAK = 120;           // MW at PUE 1.2
const AVG = 96;             // MW at 80 % IT use
const MWH = AVG * 8760;     // 0.84 TWh
const ENGINE = 412 / 40;    // 10.3 MW
const Q_ENGINE = 0.10185;   // PJM Diesel - Utility, nearest class
const Q_AERO = 0.07954;     // PJM combustion turbine 20 to 49 MW

const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; };
// LOLE in hours a year of n identical units against a constant load.
function lole(n, unit, q, load) {
  const need = Math.ceil(load / unit - 1e-9);   // units that must be in service
  let p = 0;
  for (let out = n - need + 1; out <= n; out++) p += choose(n, out) * q ** out * (1 - q) ** (n - out);
  return p * 8760;
}

describe('generic cost rows of Figure 1 (80 % load factor, no spare)', () => {
  const band = (e, capex, life = 20) => [[0.07, 2.91], [0.09, 4.0], [0.12, 6.0]]
    .map(([rate, gas]) => lcoe({ capex, ...e, gas, rate, cf: 0.8, life }));

  test('combined cycle at EIA cost is USD 39 to 64, central 48', () => {
    const [lo, mid, hi] = band(CC, 1086);
    expect([Math.round(lo), Math.round(mid), Math.round(hi)]).toEqual([39, 48, 64]);
    expect(html).toContain('Combined cycle, EIA cost: 39 to 64');
    expect(text).toContain('makes power at about USD 48 per MWh');
  });

  test('aeroderivative run flat out is USD 66 to 108, central 81', () => {
    const [lo, mid, hi] = band(AERO, 2275);
    expect([Math.round(lo), Math.round(mid), Math.round(hi)]).toEqual([66, 81, 108]);
    expect(html).toContain('Aeroderivative, run flat out: 66 to 108');
  });

  test('fuel cells are USD 137 to 203, about twice an aeroderivative and 3.4 times combined cycle', () => {
    const [lo, mid, hi] = band(FC, 8287);
    expect([Math.round(lo), Math.round(hi)]).toEqual([137, 203]);
    expect(Math.round(mid)).toBe(162);
    expect(Math.round((mid / band(AERO, 2275)[1]) * 10) / 10).toBe(2.0);
    expect(Math.round((mid / band(CC, 1086)[1]) * 10) / 10).toBe(3.4);
    expect(text).toContain('about 3.4 times a combined cycle plant at EIA cost');
  });

  test('own combined cycle with 25 % spare is USD 63 to 113 by capital cost', () => {
    const own = capex => lcoe({ capex, ...CC, heatRate: 7000, gas: 4.0, rate: 0.09, cf: 0.8 / 1.25 });
    expect(own(2800)).toBeCloseTo(89.1, 1);
    expect([Math.round(own(1450)), Math.round(own(4000))]).toEqual([63, 113]);
    expect(html).toContain('Own CC plant, 25 % spare: 63 to 113');
  });
});

describe('Step 1: the cost of waiting for a 100 MW campus', () => {
  test('a year costs about USD 0.45 billion against a USD 0.076 billion power bill', () => {
    const wait = 45e9 * 0.10 * (100 / 1000);
    const bill = MWH * 90;
    expect(wait / 1e9).toBeCloseTo(0.45, 3);
    expect((bill / 1e9).toFixed(3)).toBe('0.076');
    expect(Math.round(wait / bill)).toBe(6);
    expect((MWH / 1e6).toFixed(2)).toBe('0.84');
    expect(text).toContain('about USD 0.45 billion a year, or USD 1.2 million a day');
  });
});

describe('Step 2: capacity adequacy (Table 5)', () => {
  test.each([
    [6, 35, Q_AERO, '73.4'],
    [7, 35, Q_AERO, '10.1'],
    [8, 35, Q_AERO, '1.27'],
    [16, ENGINE, Q_ENGINE, '160'],
    [18, ENGINE, Q_ENGINE, '11.5'],
    [19, ENGINE, Q_ENGINE, '2.72'],
  ])('%i units of %f MW give the LOLE in Table 5', (n, unit, q, shown) => {
    const v = lole(n, unit, q, PEAK);
    const digits = shown.includes('.') ? shown.split('.')[1].length : 0;
    expect(v.toFixed(digits)).toBe(shown);
    expect(html).toContain(`<td>${shown}</td></tr>`);
  });

  test('14 engines pass N+2 and still miss the target by about 165 times', () => {
    const v = lole(14, ENGINE, Q_ENGINE, PEAK);
    expect(Math.round(v)).toBe(1443);
    expect(14 * ENGINE - 2 * ENGINE).toBeGreaterThanOrEqual(PEAK);
    expect(Math.round(v / 8.76 / 5) * 5).toBe(165);
    expect(text).toContain('missed the target by a factor of about 165');
  });

  test('19 engines at the 96 MW average give about 0.04 hours a year', () => {
    expect(lole(19, ENGINE, Q_ENGINE, AVG).toFixed(2)).toBe('0.04');
  });
});

describe('Step 3: cost of the bridge plant', () => {
  const plant = (n, unit, capex, rate = 0.09, gas = 4.0) =>
    lcoe({ capex, ...AERO, gas, rate, cf: AVG / (n * unit) });

  test('19 engines: USD 104.1 and 132.0 per MWh, band 85.8 to 170.0', () => {
    expect(plant(19, ENGINE, 2275).toFixed(1)).toBe('104.1');
    expect(plant(19, ENGINE, 3370).toFixed(1)).toBe('132.0');
    expect(plant(19, ENGINE, 2275, 0.07, 2.91).toFixed(1)).toBe('85.8');
    expect(plant(19, ENGINE, 3370, 0.12, 6.0).toFixed(1)).toBe('170.0');
    expect(text).toContain('USD 104.1 per MWh: capital 58.0');
  });

  test('8 aeroderivatives: USD 130.1 and 170.0 per MWh', () => {
    expect(plant(8, 35, 2275).toFixed(1)).toBe('130.1');
    expect(plant(8, 35, 3370).toFixed(1)).toBe('170.0');
  });

  test('engine capital USD 445 to 660 million; fixed cost USD 51 to 74 million, 60 to 88 per MWh', () => {
    const kw = 19 * ENGINE * 1000;
    expect([Math.round((2275 * kw) / 1e6), Math.round((3370 * kw) / 1e6)]).toEqual([445, 660]);
    const fixed = capex => (capex * crf(0.09, 20) + AERO.fom) * kw;
    expect([Math.round(fixed(2275) / 1e6), Math.round(fixed(3370) / 1e6)]).toEqual([51, 74]);
    expect([Math.round(fixed(2275) / MWH), Math.round(fixed(3370) / MWH)]).toEqual([60, 88]);
    expect(text).toContain('USD 51 to 74 million a year, adds USD 60 to 88 per MWh');
  });
});

describe('Step 4: island frequency after a unit trip', () => {
  const step = (unit, base, h, droop = 0.05) => {
    const p = unit / base;
    return { rocof: (p / (2 * h)) * 60, ss: p * droop * 60 };
  };

  test('one engine trip: RoCoF 0.83 and 8.3 Hz/s, steady state 0.17 Hz', () => {
    const base = 18 * ENGINE;
    expect(step(ENGINE, base, 2).rocof.toFixed(2)).toBe('0.83');
    expect(step(ENGINE, base, 0.2).rocof.toFixed(1)).toBe('8.3');
    expect(step(ENGINE, base, 2).ss.toFixed(2)).toBe('0.17');
    expect(text).toContain('RoCoF −0.83 Hz per second at H = 2 s and −8.3 Hz per second at H = 0.2 s');
  });

  test('one aeroderivative trip: RoCoF 0.46 Hz/s at H 9.3 s, steady state 0.43 Hz', () => {
    expect(step(35, 245, 9.3).rocof.toFixed(2)).toBe('0.46');
    expect(step(35, 245, 9.3).ss.toFixed(2)).toBe('0.43');
  });
});

describe('Section 5: emissions and gas at 100 MW', () => {
  test('CO2 is about 0.29 million t on the grid and 0.42 on gas', () => {
    expect(((MWH * 767.2) / 2204.62 / 1e6).toFixed(2)).toBe('0.29');
    expect(((AERO.heatRate * 53.06 * MWH) / 1e12).toFixed(2)).toBe('0.42');
  });

  test('gas use is about 21,800 MMBtu a day, 0.021 Bcf/d', () => {
    const mmbtu = (AVG * 1000 * 24 * AERO.heatRate) / 1e6;
    expect(Math.round(mmbtu / 100) * 100).toBe(21800);
    expect((mmbtu / 1.037e6).toFixed(3)).toBe('0.021');
    expect(text).toContain('about 21,800 MMBtu a day, about 0.021 Bcf/d');
  });
});

describe('report form', () => {
  test('ends with a Continual improvement section before the references', () => {
    const improve = html.indexOf('id="improve-h"');
    expect(improve).toBeGreaterThan(0);
    expect(improve).toBeLessThan(html.indexOf('id="references"'));
    expect(html).toContain('>9. Continual improvement</h2>');
  });

  test('every table and figure has a numbered caption, and each is cited in the text', () => {
    const tables = [...html.matchAll(/<caption>Table (\d+)\./g)].map(m => Number(m[1]));
    expect(tables).toEqual(tables.map((_, i) => i + 1));
    const figs = [...html.matchAll(/<figcaption>Figure (\d+)\./g)].map(m => Number(m[1]));
    expect(figs).toEqual([1, 2]);
    const body = text.replace(/Table \d+\. [^.]*\./g, '');
    for (const n of tables) expect({ n, cited: new RegExp(`Tables? (\\d+ and )?${n}\\b`).test(body) }).toEqual({ n, cited: true });
  });

  test('every reference is cited and every citation has a reference', () => {
    const cited = new Set([...html.matchAll(/href="#ref-(\d+)"/g)].map(m => m[1]));
    const listed = new Set([...html.matchAll(/<li id="ref-(\d+)"/g)].map(m => m[1]));
    expect([...listed].filter(x => !cited.has(x))).toEqual([]);
    expect([...cited].filter(x => !listed.has(x))).toEqual([]);
  });

  test('links the documentation of each tool used', () => {
    for (const tool of ['generation_capacity_reliability', 'energy_tech_screen', 'microgrid_load_step_screen']) {
      expect(html).toContain(`docs/mcp/tools/${tool}.md`);
    }
  });

  test('carries no price list and no code-compliance claim', () => {
    expect(text).not.toMatch(/complies with|compliant with|code compliance is shown/i);
    expect(text).toContain('A qualified engineer checks');
  });
});


describe('figures added after the Gemini review', () => {
  test('fuel cells with 25 % spare units cost USD 166 to 244 per MWh', () => {
    const fc = (rate, gas) => lcoe({ capex: 8287, ...FC, gas, rate, cf: 0.8 / 1.25 });
    expect([Math.round(fc(0.07, 2.91)), Math.round(fc(0.12, 6.0))]).toEqual([166, 244]);
    expect(text).toContain('166 to 244 with 25 % spare units');
  });

  test('aeroderivative bridge keeps USD 86 to 126 per MWh of fixed cost after the grid comes', () => {
    const kw = 8 * 35 * 1000;
    const fixed = capex => ((capex * crf(0.09, 20) + AERO.fom) * kw) / MWH;
    expect([Math.round(fixed(2275)), Math.round(fixed(3370))]).toEqual([86, 126]);
    expect(text).toContain('the grid price plus 86 to 126 of fixed cost');
  });

  test('with only 14 engines in service a trip gives RoCoF 1.15 Hz/s and 0.23 Hz', () => {
    const p = ENGINE / (13 * ENGINE);
    expect(((p / 4) * 60).toFixed(2)).toBe('1.15');
    expect((p * 0.05 * 60).toFixed(2)).toBe('0.23');
    expect(text).toContain('RoCoF −1.15 Hz per second, steady state 59.77 Hz (−0.23 Hz)');
  });
});

describe('series map', () => {
  const blog = path.join(__dirname, '..', '..', 'content', 'blog');
  const PUBLISHED = [
    ['ai-data-center-megaproject-cost-and-constraints.html', 1],
    ['ai-data-center-cost-per-gigawatt.html', 2],
    ['ai-data-center-power-and-long-lead-equipment.html', 3],
    ['ai-data-center-campus-map-stages-and-sponsors.html', 4],
    ['ai-data-center-announcement-cost-check.html', 5],
  ];
  const APPENDICES = ['ai-data-center-appendix-a-cost-method-sources.html', 'ai-data-center-appendix-b-campus-tables.html'];
  const box = html.slice(html.indexOf('aria-label="Series map"'), html.indexOf('</aside>'));
  const SELF = 'powering-ai-data-centers-grid-gas-turbines-nuclear.html';

  test('is Part 6 and links each published part under its own number', () => {
    expect((box.match(/<li>/g) || []).length).toBe(6);
    expect(box).toContain('<strong>Part 6: Powering AI data centers: grid, gas turbines and nuclear. You are here.</strong>');
    for (const [file, n] of PUBLISHED) {
      const own = fs.readFileSync(path.join(blog, file), 'utf8');
      expect(own).toContain(`<p class="part">Part ${n} of the series`);
      expect(box).toContain(`<li><a href="${file}">Part ${n}: `);
    }
    for (const file of APPENDICES) expect(box).toContain(`href="${file}"`);
    expect(html).toContain('<p class="part">Part 6 of the series');
  });

  test('names no part number beyond the published plan', () => {
    const text = html.replace(/<[^>]+>/g, ' ');
    const cited = [...text.matchAll(/\bParts? (\d+)/g)].map(m => Number(m[1]));
    expect(cited.length).toBeGreaterThan(0);
    expect(Math.max(...cited)).toBeLessThanOrEqual(6);
    expect(text).not.toMatch(/Part 3 of this series designs|Part 6 extends|four lenses/);
  });

  test('every published part and appendix links here from its road map', () => {
    for (const file of [...PUBLISHED.map(([f]) => f), ...APPENDICES]) {
      const own = fs.readFileSync(path.join(blog, file), 'utf8');
      const next = own.slice(own.indexOf('id="next"'));
      expect({ file, linked: next.includes(`<a href="${SELF}">Part 6: `) }).toEqual({ file, linked: true });
      expect({ file, stale: own.includes('Parts 6 to 9') }).toEqual({ file, stale: false });
    }
    expect(fs.readFileSync(path.join(blog, 'index.html'), 'utf8')).toContain(`href="${SELF}"`);
  });

  test('every relative link on the page resolves to a file in content/blog', () => {
    const hrefs = [...html.matchAll(/href="([^"#:]+\.html)(#[^"]*)?"/g)].map(m => m[1]);
    expect(hrefs.length).toBeGreaterThan(7);
    for (const href of hrefs) {
      expect({ href, ok: fs.existsSync(path.join(blog, href)) }).toEqual({ href, ok: true });
    }
  });

  test('page body carries the site theme class', () => {
    expect(html).toContain('<body class="theme-page">');
  });
});

describe('public page carries no internal material', () => {
  test.each([
    ['job code', /MPDC\d/],
    ['link placeholder', /\[link\]/],
    ['review status', /owner review|Not approved for publication/i],
    ['LinkedIn draft box', /li-box|For LinkedIn/],
  ])('no %s', (_, re) => {
    expect(html).not.toMatch(re);
  });
});


describe('second read s2: wording matches the sources and the arithmetic', () => {
  const meta = html.match(/<meta name="description" content="([^"]+)"/)[1];

  test('grid power is compared with the flat-out rows and the own plant with spare units (s2-2)', () => {
    expect(text).not.toContain('Grid power costs about the same');
    expect(text).toContain('Grid power costs more than these flat-out figures');
    expect(text).toContain('close to an own plant with 25 % spare units (about USD 89)');
  });

  test('the Figure 1 note gives the capital-cost basis of the own-plant row (s2-3)', () => {
    const note = text.match(/Sources: EIA industrial prices.*?agrees\./)[0];
    expect(note).toContain('The own CC plant row is the exception: its band is a capital cost of USD 1,450 to 4,000 per kW at 9 % and USD 4.00');
  });

  test('reference 21 is a behind-the-meter gas plant, its use for engines assumed (s2-4)', () => {
    expect(text).not.toMatch(/turbine and engine plant/);
    expect(text).toContain('A recent behind-the-meter gas plant was reported');
    expect(text).toContain('Its use as the cost of an engine plant is assumed');
  });

  test('engine costs are marked assumed in the metadata, Summary and Section 7 (s2-5)', () => {
    for (const m of html.match(/"?description"?\s*(?:content=|:)\s*"[^"]+"/g)) expect(m).toContain('cost assumed');
    expect(meta).toContain('cost assumed equal to an aeroderivative');
    const answer = text.match(/Answer\. .*?A qualified engineer checks any real design\./)[0];
    expect(answer).toContain('cost assumed equal to EIA\'s aeroderivative');
    expect(answer).toContain('at constant peak');
    expect(text).toContain('with 30 % less capital (assumed: same cost per kW)');
  });

  test('the nuclear restart sentence does not claim the full record (s2-6)', () => {
    expect(text).not.toContain('restarts on record');
    expect(text).toContain('Two restarts with announced dates are 835 MW');
  });

  test('the change log claims recalculation of tool results only (s2-7)', () => {
    expect(text).not.toContain('Every number was recalculated');
    expect(text).toContain('Every tool result was recalculated with the digitalmodel engine and the live tools');
  });

  test('hand check prints factors that multiply to the stated term (s2 note)', () => {
    const q = Q_ENGINE;
    const term = choose(19, 8) * q ** 8 * (1 - q) ** 11;
    expect(term.toExponential(3)).toBe('2.685e-4');
    expect(+(75582 * 1.158e-8 * 0.3068).toExponential(3)).toBeCloseTo(2.685e-4, 7);
    expect(text).toContain('75,582 × 1.158 × 10 -8 × 0.3068 = 2.685 × 10 -4');
  });
});
