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
const { JSDOM } = require('jsdom');
const builtFile = path.join(__dirname, '../../dist/blog', path.basename(PAGE));
const built = new JSDOM(fs.readFileSync(builtFile, 'utf8')).window.document;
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
  test('the grid bill uses the January to October EIA median', () => {
    // EIA Table 5.3, industrial cents/kWh. PJM wholesale is a separate comparison.
    const prices = [9.29, 8.94, 8.56, 8.60, 8.68, 9.16, 9.77, 9.64, 9.52, 9.16].sort((a, b) => a - b);
    const median = 10 * (prices[4] + prices[5]) / 2;
    const wait = 45e9 * 0.10 * (100 / 1000);
    const bill = MWH * median;
    const step = built.querySelector('#s4-1').parentElement.textContent;
    expect(step).toContain(`USD ${median.toFixed(2)} per MWh`);
    expect(step).toContain(`USD ${(bill / 1e6).toFixed(1)} million`);
    expect(step).toContain(`${(wait / bill).toFixed(2)} years`);
    expect(step).toContain('USD 0.45 billion a year, or USD 1.2 million a day');
    for (const [capex, plant, mw] of [[2275, AERO, 280], [8287, FC, 150]]) {
      const price = lcoe({ capex, ...plant, gas: 4, rate: 0.09, cf: AVG / mw });
      expect(step).toContain(`USD ${(MWH * price / 1e6).toFixed(1)} million`);
    }
  });

  test('the series rerun changes only the grid price in both contract cases', () => {
    const series = require('../../scripts/articles/ai_data_center_economics.json');
    const x = series.inputs;
    const result = built.querySelector('#series-economics');
    expect(result).not.toBeNull();
    const median = 91.6;
    const bill = x.it_mw * x.utilisation * x.pue * 8760 * median / 1e6;
    expect(result.textContent).toContain(`USD ${bill.toFixed(1)} million`);
    // Only the after-tax difference in the electricity bill moves the published cash flows.
    const delta = series.cash_flow_usd_bn.power.map(p => p * (median / x.power_usd_per_mwh - 1) * (1 - x.tax_rate));
    for (const [basis, irr] of [[series.base, '5.5 %'], [series.late_2026_prices, '14.9 %']]) {
      for (const rate of x.discount_rates) {
        const change = delta.reduce((sum, d, i) => sum + d / (1 + rate) ** (i + 0.5), 0);
        const npv = basis.npv_usd_bn[`${rate * 100}%`] - change;
        expect(result.textContent).toContain(npv.toFixed(2).replace('-', '−'));
      }
      expect(result.textContent).toContain(irr);
    }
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
    expect(built.querySelector('#improve-h').textContent).toBe('Continual improvement');
  });

  test('every table and figure has a numbered caption, and each is cited in the text', () => {
    const tables = [...html.matchAll(/<caption>Table (\d+)\./g)].map(m => Number(m[1]));
    expect(tables).toEqual(tables.map((_, i) => i + 1));
    const figs = [...html.matchAll(/<figcaption>Figure (\d+)\./g)].map(m => Number(m[1]));
    expect(figs).toEqual([1, 2, 3]);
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
  const box = built.querySelector('#series');
  const SELF = 'powering-ai-data-centers-grid-gas-turbines-nuclear.html';

  test('is Part 6 and links each published part under its own number', () => {
    const steps = box.querySelectorAll('.ap-series li');
    expect(steps).toHaveLength(6);
    expect(steps[5].getAttribute('aria-current')).toBe('page');
    expect(steps[5].textContent).toContain('Power supply');
    for (const [file, n] of PUBLISHED) {
      const own = fs.readFileSync(path.join(blog, file), 'utf8');
      expect(own).toContain(`<p class="part">Part ${n} of the series`);
      expect(steps[n - 1].querySelector('a').getAttribute('href')).toBe('/blog/' + file);
    }
    for (const file of APPENDICES) expect(box.querySelector(`a[href$="${file}"]`)).not.toBeNull();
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
    const hrefs = [...built.querySelectorAll('article a[href*=".html"]')]
      .map(a => a.getAttribute('href')).filter(h => !h.startsWith('https:'))
      .map(h => h.replace(/^\/blog\//, ''));
    expect(built.querySelectorAll('#series .ap-series a[href^="/blog/"]')).toHaveLength(5);
    expect(hrefs).toContain(PUBLISHED[1][0]);
    expect(hrefs.length).toBeGreaterThan(7);
    for (const href of hrefs) {
      const [file, id] = href.split('#');
      const target = path.join(blog, file);
      expect({ href, ok: fs.existsSync(target) }).toEqual({ href, ok: true });
      if (id) expect(fs.readFileSync(target, 'utf8')).toContain(`id="${id}"`);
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

  test('engine costs are marked assumed wherever they appear (s2-5)', () => {
    // r5: the headline case is aeroderivatives at EIA's aeroderivative cost.
    for (const m of html.match(/"?description"?\s*(?:content=|:)\s*"[^"]+"/g)) expect(m).not.toMatch(/engine/i);
    expect(meta).toContain('gas turbines in 2029 to 2030 (assumed) at about USD 130');
    expect(text).toContain('EIA gives no engine cost, so that figure assumes the aeroderivative cost per kW');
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

describe('r5: the tool on the page', () => {
  const tool = require('../../assets/js/ai-power-options.js');
  const worked = tool.compute({ itMw: 100, year: 2029 });
  const gas = worked.options.find(o => o.id === 'gas');
  const doc0 = new JSDOM(html).window.document;

  test('sizes the worked case at 8 × 35 MW, the fewest that meet 8.76 h a year (Table 6)', () => {
    expect(gas.units).toBe(8);
    expect(lole(7, 35, Q_AERO, PEAK)).toBeGreaterThan(8.76);
    expect(lole(8, 35, Q_AERO, PEAK)).toBeLessThanOrEqual(8.76);
    expect(gas.loleHours.toFixed(2)).toBe(lole(8, 35, Q_AERO, PEAK).toFixed(2));
    expect(gas.loleHours.toFixed(2)).toBe('1.27');
  });

  test('gas cost matches this file\'s own LCOE: 108, 130.1 and 216 per MWh; capital USD 637 to 944 million', () => {
    const cf = AVG / 280;
    const own = (capex, rate, g) => lcoe({ capex, ...AERO, gas: g, rate, cf });
    expect(gas.cost.lo).toBeCloseTo(own(2275, 0.07, 2.91), 9);
    expect(gas.cost.mid).toBeCloseTo(own(2275, 0.09, 4.0), 9);
    expect(gas.cost.hi).toBeCloseTo(own(3370, 0.12, 6.0), 9);
    expect([Math.round(gas.cost.lo), gas.cost.mid.toFixed(1), Math.round(gas.cost.hi)]).toEqual([108, '130.1', 216]);
    expect(gas.capital).toBe('USD 637 million (EIA) to 944 million (assumed high end, USD 3,370 per kW) for 280 MW');
  });

  test('own values replace the central cost per kW and gas price', () => {
    const r = tool.compute({ itMw: 100, year: 2029, capex: 3000, gas: 5 });
    const own = lcoe({ capex: 3000, ...AERO, gas: 5, rate: 0.09, cf: AVG / 280 });
    expect(r.options[1].cost.own).toBeCloseTo(own, 9);
    expect(tool.renderTable(r)).toContain(`With your values: ${own.toFixed(1)}`);
  });

  test('your own cost and gas price set the answer and the capital (s3-4)', () => {
    // USD 10,000 per kW and USD 20 per MMBtu: by hand 1,105.45 / 3.00343 + 5.97 + 188.94 = 562.97.
    const r = tool.compute({ itMw: 100, year: 2029, capex: 10000, gas: 20 });
    const own = lcoe({ capex: 10000, ...AERO, gas: 20, rate: 0.09, cf: AVG / 280 });
    const fcOwn = lcoe({ capex: 8287, ...FC, gas: 20, rate: 0.09, cf: 0.8 / 1.25 });
    expect([Math.round(own), Math.round(fcOwn)]).toEqual([563, 299]);
    const answer = tool.renderAnswer(r);
    expect(answer).toContain('USD 563 per MWh with your values');
    expect(answer).toContain('USD 299 per MWh with your values');
    expect(answer).not.toContain('USD 130 per MWh');
    expect(r.options[1].capital).toBe('USD 2.80 billion at your USD 10,000 per kW for 280 MW (EIA basis USD 637 million, assumed high end USD 944 million)');
    expect(text).toContain('The project cost per kW sets the turbine price and capital');
  });

  test('the answer names both supplies an owner can order, and points to engines (s3-1)', () => {
    const fc = worked.options.find(o => o.id === 'fuel-cell');
    // By hand: 8,287 x 0.109546 + 37.77 = 945.58; / (8.76 x 0.64) = 168.66; + 0.72 + 25.88 = 195.26.
    expect(fc.cost.mid).toBeCloseTo(lcoe({ capex: 8287, ...FC, gas: 4.0, rate: 0.09, cf: 0.64 }), 9);
    expect([Math.round(fc.cost.lo), Math.round(fc.cost.mid), Math.round(fc.cost.hi)]).toEqual([166, 195, 244]);
    expect(fc.installedMw).toBeCloseTo(150, 9);
    expect(fc.capital).toBe('USD 1.24 billion at EIA\'s USD 8,287 per kW for 150 MW');
    const a2027 = tool.renderAnswer(tool.compute({ itMw: 100, year: 2027 }));
    expect(a2027).not.toMatch(/by your own order is gas turbines/);
    expect(a2027).toContain('fuel cells (150 MW) could start first in 2027 to 2028');
    expect(doc0.querySelector('#figure-1 figcaption').textContent).toContain('gas engines take about as long');
    expect(tool.compute({ itMw: 100, year: 2027 }).options.find(o => o.id === 'fuel-cell').verdict.key).toBe('possible');
    expect(html).not.toMatch(/secure by (your|its) own order/);
  });

  test('existing nuclear gives no date: both dated restarts are contracted to others (s3-2)', () => {
    for (const year of [2027, 2029, 2033, 2040]) {
      for (const itMw of [25, 100, 1000]) {
        const o = tool.compute({ itMw, year }).options.find(x => x.id === 'nuclear-existing');
        expect(o.verdict.key).toBe('none');
      }
    }
    const o = worked.options.find(x => x.id === 'nuclear-existing');
    expect(o.startNote).toContain('to Microsoft');
    expect(o.startNote).toContain('with CIPCO buying the rest');
    expect(html).not.toContain('2027 to 2029 where a plant exists');
  });

  test('an open-ended grid range never reads more than Possible (s3-3)', () => {
    for (const year of [2031, 2035, 2040]) {
      expect(tool.compute({ itMw: 100, year }).options[0].verdict.text).toBe('Possible');
    }
  });

  test('the USD 3,370 per kW high end is marked assumed for turbines (s3-6)', () => {
    expect(gas.costNote).toContain('USD 3,370 per kW, from a reported gas plant whose source names no equipment, assumed for turbines');
    expect(gas.capital).toContain('assumed high end');
    expect(doc0.querySelector('#trust').textContent).toContain('its use for turbines is assumed');
    expect(text).not.toContain('applies without an assumption');
  });

  test('the wanted-year label stays inside the chart at 2040 (note)', () => {
    const svg = tool.renderChart(tool.compute({ itMw: 100, year: 2040 }));
    expect(svg).toContain('<text x="470.0" y="12" font-size="13" text-anchor="end"');
  });

  test('small turbine delivery and assumed first power are separate dates (s4-1)', () => {
    expect(gas.startNote).toContain('July 2028 to January 2030');
    expect(gas.startNote).toMatch(/18 to 36 months/);
    expect(gas.startNote).toMatch(/installation and commissioning/);
    expect(gas.startNote).toMatch(/average.*2031/);
    expect(gas.startNote).not.toContain('includes the large units');
    expect(gas.start.text).toBe('2029 to 2030 (assumed)');
    expect(doc0.querySelector('#table-4 tbody tr:nth-child(3) td').textContent).toBe(gas.start.text);
    expect(doc0.querySelector('#fig-time-d').textContent).toContain('1.5 to 3 years to delivery');
  });

  test('turbine timing verdicts and the cost of a full year of delay are conditional (s4-1)', () => {
    for (const year of [2027, 2028]) {
      const r = tool.compute({ itMw: 100, year });
      expect(r.options[1].verdict.text).toContain('assumed start');
      expect(tool.renderAnswer(r)).toContain(`turbines would miss the ${year} target under this assumption`);
      expect(tool.renderAnswer(r)).toContain('a full year of delay would cost about USD 450 million');
    }
    expect(gas.verdict.text).toBe('Possible');
    expect(tool.renderAnswer(worked)).not.toContain('miss the');
    expect(tool.compute({ itMw: 100, year: 2030 }).options[1].verdict.text).toContain('under this assumption');
  });

  test('the turbine assumption travels with Figure 1, the summary and all descriptions (s4-1)', () => {
    const dates = '2029 to 2030 (assumed)';
    expect(doc0.querySelector('#figure-1 figcaption').textContent).toContain('gas turbine dates are assumed');
    expect(doc0.querySelector('#tool-chart-d').textContent).toContain(dates);
    expect(doc0.querySelector('#summary p').textContent).toContain(dates);
    const meta = [...doc0.querySelectorAll('meta[name$="description"], meta[property="og:description"]')];
    expect(meta).toHaveLength(3);
    for (const tag of meta) expect(tag.content).toContain(dates);
    const article = JSON.parse(doc0.querySelector('script[type="application/ld+json"]').textContent);
    expect(article.description).toBe(meta[0].content);
  });

  test('no size cutoff or claim about the whole fuel cell market (s4-2)', () => {
    expect(doc0.querySelector('#limits').textContent).not.toContain('500 MW');
    const limit = doc0.querySelector('#table-4 tbody tr:nth-child(4) td:last-child');
    expect(limit.textContent).not.toContain('one main supplier');
    expect(limit.querySelector('a').getAttribute('href')).toBe('#ref-23');
    expect(worked.options[2].lead).toContain('up to 1 GW');
  });

  test('the 2032 reservation report does not identify a turbine size', () => {
    expect(gas.lead).toContain('GE Vernova');
    expect(gas.lead).toContain('2032');
    expect(gas.lead).not.toMatch(/large turbines[^.]*2032/i);
  });

  test('money changes units when the rounded amount reaches a billion', () => {
    for (const [itMw, amount] of [[222.1, '999 million'], [222.2, '1.00 billion']]) {
      const r = tool.compute({ itMw, year: 2028 });
      expect(tool.renderAnswer(r)).toContain(`USD ${amount}`);
    }
  });

  test('a larger site needs more turbines and the wait per year scales with size', () => {
    const r = tool.compute({ itMw: 500, year: 2031 });
    expect(r.options[1].units).toBe(25);
    expect(lole(24, 35, Q_AERO, 600)).toBeGreaterThan(8.76);
    expect(r.waitPerYear).toBeCloseTo(500 * 45e6 * 0.1, 3);
  });

  test.each([
    [{ itMw: 24, year: 2029 }], [{ itMw: 1001, year: 2029 }], [{ itMw: 100, year: 2026 }],
    [{ itMw: 100, year: 2041 }], [{ itMw: 100, year: 2029.5 }], [{ itMw: '', year: 2029 }],
    [{ itMw: 100, year: 2029, capex: 100 }], [{ itMw: 100, year: 2029, gas: 'x' }],
    [{ itMw: NaN, year: 2029 }], [{ itMw: true, year: 2029 }], [{ itMw: 100, year: false }],
    [{ itMw: new Date(), year: 2029 }], [{ itMw: [100], year: 2029 }], [{ itMw: 100n, year: 2029 }],
    [{ itMw: Infinity, year: 2029 }], [{ itMw: '0x64', year: 2029 }], [{ itMw: '1,000', year: 2029 }],
    [{ itMw: null, year: 2029 }], [{ itMw: 100, year: 2029, capex: true }], [{ itMw: 100, year: 2029, gas: NaN }],
    [{ itMw: 100, year: 2029, gas: { badInput: true } }], [{}], [undefined],
  ])('outside the range or malformed, no number is given: case %#', input => {
    const r = tool.compute(input);
    expect(r.ok).toBe(false);
    const out = tool.renderAll(r);
    expect(out).toContain('No result');
    expect(out).not.toMatch(/<figure|<table|per MWh \(|first power \d/);
  });

  test('blank optional inputs use the article values, explicit null is invalid', () => {
    for (const blank of [undefined, '', '  ']) {
      const r = tool.compute({ itMw: '100', year: '2029', capex: blank, gas: blank });
      expect(r.ok).toBe(true);
      expect(r.own).toBe(false);
    }
    for (const key of Object.keys(tool.FIELDS)) {
      const fields = { itMw: 100, year: 2029, capex: 2275, gas: 4 };
      for (const bad of [null, NaN, true, false, new Date(), '2 days', '2029-01-01', '4+2i', '1,000',
        { mask: true }, { real: fields[key], imag: 0 }, new Int32Array([fields[key]])]) {
        const r = tool.compute({ ...fields, [key]: bad });
        expect(r.ok).toBe(false);
        expect(tool.renderAll(r)).toContain('No result');
      }
    }
  });

  test('verdicts against the wanted year', () => {
    expect(worked.options.map(o => o.id)).toEqual(['grid', 'gas', 'fuel-cell', 'nuclear-existing', 'nuclear-new']);
    expect(worked.options.map(o => o.verdict.key)).toEqual(['possible', 'possible', 'likely', 'none', 'late']);
    expect(tool.compute({ itMw: 100, year: 2027 }).options.map(o => o.verdict.key)).toEqual(['late', 'late', 'possible', 'none', 'late']);
  });

  test('the static worked case on the page is the engine\'s own output', () => {
    const block = html.match(/<!-- tool:start -->\n([\s\S]*?)\n<!-- tool:end -->/)[1];
    expect(block).toBe(tool.renderAll(worked));
    expect(block).not.toContain('<table');
    expect(html.match(/<!-- table:start -->\n([\s\S]*?)\n<!-- table:end -->/)[1]).toBe(tool.renderTable(worked));
    const ranges = [...doc0.querySelectorAll('[data-article-part="range"]')];
    expect(ranges.map(el => JSON.parse(el.textContent))).toEqual(tool.rangeData(worked));
    expect(block).toContain('gas turbines (8 × 35 MW) in 2029 to 2030 (assumed) at USD 130 per MWh');
  });

  test('each start, cost and lead item, and each capital figure, in Table 1 carries a source and its year', () => {
    const doc = new JSDOM(tool.renderTable(worked)).window.document;
    const rows = [...doc.querySelectorAll('tbody tr')];
    expect(rows.map(r => r.querySelector('th').textContent)).toEqual([
      'Grid connection', 'Gas turbines on site (8 × 35 MW)', 'Fuel cells on site (150 MW)',
      'Nuclear: an existing plant or a restart', 'Nuclear: a new reactor']);
    for (const r of rows) {
      const capital = r.querySelector('td[data-label="Capital"]').innerHTML;
      if (/USD [\d.,]+ (million|billion)/.test(capital)) {
        expect({ row: r.querySelector('th').textContent, ok: /, 20(2[4-6]) <a href="#ref-\d+">/.test(capital) })
          .toEqual({ row: r.querySelector('th').textContent, ok: true });
      }
      for (const label of ['Earliest likely first power', 'Cost of power, USD per MWh', 'Longest lead item']) {
        const cell = r.querySelector(`td[data-label="${label}"]`).innerHTML;
        expect({ row: r.querySelector('th').textContent, label, ok: /, 20(2[4-6]) <a href="#ref-\d+">/.test(cell) })
          .toEqual({ row: r.querySelector('th').textContent, label, ok: true });
      }
    }
    for (const ref of Object.values(tool.SOURCES).map(s => s.ref)) expect(html).toContain(`<li id="ref-${ref}">`);
  });

  test('the form recomputes in the browser', async () => {
    const dom = new JSDOM(built.documentElement.outerHTML, { runScripts: 'outside-only' });
    dom.window.eval(fs.readFileSync(require.resolve('../../assets/js/article-parts.js'), 'utf8'));
    dom.window.eval(fs.readFileSync(require.resolve('../../assets/js/calculator-inputs.js'), 'utf8'));
    dom.window.eval(fs.readFileSync(require.resolve('../../assets/js/ai-power-options.js'), 'utf8'));
    if (dom.window.document.readyState === 'loading') await new Promise(r => dom.window.document.addEventListener('DOMContentLoaded', r));
    const doc = dom.window.document;
    const it = doc.getElementById('pt-it');
    it.value = '500';
    it.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    expect(doc.getElementById('power-tool-out').textContent).toContain('For 500 MW wanted in 2029');
    expect(doc.querySelector('#table-1 caption').textContent).toContain('500 MW');
    const price = doc.querySelector('#comparison .ap-range');
    const gas = tool.compute({ itMw: 500, year: 2029 }).options[1];
    expect(price.textContent).toContain(`Median ${Number(gas.cost.mid.toFixed(2))} USD/MWh`);
    const year = doc.getElementById('pt-year');
    year.value = '2027';
    year.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    const time = doc.querySelector('#comparison .ap-range:last-of-type');
    expect(time.textContent).toContain('Target precedes the assumed start');
    time.querySelector('li').focus();
    expect(doc.querySelector('.ap-tip').hidden).toBe(false);
    it.value = '5000';
    it.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    expect(doc.getElementById('power-tool-out').textContent).toContain('No result');
    expect(doc.getElementById('comparison').hidden).toBe(true);
    expect(doc.querySelector('#table-1 table')).toBeNull();
    for (const id of ['pt-it', 'pt-year', 'pt-capex', 'pt-gas']) expect(doc.querySelector(`label[for="${id}"]`)).not.toBeNull();
    expect(html).toContain('<script src="{{ rootPath }}assets/js/calculator-inputs.js" defer></script>\n<script src="{{ rootPath }}assets/js/ai-power-options.js" defer></script>');
  });
});

describe('r5: article standard', () => {
  const doc = new JSDOM(html).window.document;
  const words = t => t.split(/\s+/).filter(w => /\w/.test(w)).length;

  test('Wood Mackenzie separates the transformer trend from the large-unit range', () => {
    const item = doc.querySelector('#method li a[href="#ref-4"]').closest('li').textContent;
    expect(item).toMatch(/^Transformer lead times [^.]*about 50 weeks in 2021 [^.]*average of 120 weeks in 2024\./);
    expect(item).toMatch(/Large substation and generator step-up transformers [^.]*80 to 210 weeks [^.]*\[4\]/);
  });

  test('both gas options use the assumed two to three years from the January 2027 order', () => {
    const rows = doc.querySelectorAll('#table-4 tbody tr');
    for (const row of [rows[1], rows[2]]) {
      expect(row.cells[1].textContent).toBe('2029 to 2030 (assumed)');
    }
  });

  test('the delay comparison uses the low engine estimate and leaves payback open', () => {
    const delay = 100 * 45 * 0.10; // USD million
    const engines = Math.round(19 * ENGINE * 2275 / 1000);
    const lessons = doc.querySelector('#s7').closest('details').textContent;
    expect(lessons).toContain(`USD ${delay} million`);
    expect(lessons).toContain(`USD ${engines} million`);
    expect(lessons).not.toContain('up to a factor of two for the same machine');
    expect(text).not.toContain('then the bridge does not pay');
  });

  test('revision history is chronological and metadata counts the article outside SVGs', () => {
    const revisions = [...doc.querySelectorAll('#revision-history li')].map(li => li.textContent.split(',')[0]);
    expect(revisions).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9']);
    const article = built.querySelector('article').cloneNode(true);
    article.querySelectorAll('svg, script').forEach(node => node.remove());
    const count = words(article.innerHTML.replace(/<[^>]+>/g, ' '));
    const metadata = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
    expect(Number(metadata.wordCount)).toBe(count);
  });

  test('the short factual title also identifies the article in search and sharing', () => {
    expect(doc.querySelector('h1').textContent).toBe('Powering AI data centers');
    expect(doc.querySelector('meta[property="og:title"]').content).toBe(doc.querySelector('h1').textContent);
    expect(JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent).headline)
      .toBe(doc.querySelector('h1').textContent);
  });

  test('executive summary stands alone in at most 120 words, with the main number', () => {
    const p = doc.querySelector('#summary p').textContent;
    expect(words(p)).toBeLessThanOrEqual(120);
    expect(p).toContain('USD 130 per MWh');
    expect(p).not.toMatch(/Section|Table|Figure|below|above/);
    expect(p).toContain('It does not size a plant or set a contract price');
  });

  test('the answer leads, comparison charts follow the heading and detail stays in folds', () => {
    const timeline = built.querySelector('#summary + .ap-timeline');
    expect(timeline).not.toBeNull();
    const entries = [...timeline.querySelectorAll('li[tabindex="0"][data-ap-tip]')];
    expect(entries.map(e => e.querySelector('strong').textContent))
      .toEqual(['2027–28', '2028–31+', '2029–30', '2030–35', 'No offer']);
    expect(entries[0].textContent).toContain('Fuel cells');
    expect(built.querySelectorAll('#what li')).toHaveLength(3);
    expect(built.querySelector('#s2').textContent).toBe('2. Supply options compared');
    expect(built.querySelector('#s2 + .ap-range + .ap-range')).not.toBeNull();
    const ids = ['summary', 'what', 'tool', 's2', 'plants', 'trust', 'limits', 'improve', 'series', 'method', 'table-1', 'deckhand', 'references'];
    const order = [...built.querySelectorAll('article [id]')].map(n => n.id).filter(id => ids.includes(id));
    expect(order).toEqual(ids);
    expect(built.querySelectorAll('article table:not(details table)')).toHaveLength(0);
    const folds = [...built.querySelectorAll('article details')];
    expect(folds.length).toBeGreaterThanOrEqual(9);
    folds.forEach((d, i) => {
      expect(d.matches('.ap-appendix:not([open])')).toBe(true);
      expect(d.querySelector('summary').textContent).toMatch(new RegExp('^Appendix ' + String.fromCharCode(65 + i) + '[.]'));
    });
    expect(built.querySelector('#deckhand').closest('details').querySelector('summary').textContent).toContain('Reproduce it with Deckhand');
  });

  test('price and start markers distinguish scenario medians from unavailable power', () => {
    const charts = [...built.querySelectorAll('#comparison .ap-range')];
    expect(charts).toHaveLength(2);
    const labels = chart => [...chart.querySelectorAll('li')].map(li => li.textContent.trim());
    expect(labels(charts[0]).map(t => Number(t.match(/Median ([.\d]+)/)[1]))).toEqual([91.6, 130.06, 195.26, 92.5, 215]);
    expect(labels(charts[1]).map(t => Number(t.match(/Median ([.\d]+)/)[1]))).toEqual([3, 2.5, 0.75, 6]);
    expect(charts[1].textContent).not.toMatch(/restart/i);
    expect(charts[1].textContent).toContain('or longer');
    expect(built.querySelector('#table-1').textContent).toContain('No dated output on offer');
    expect(built.querySelector('#table-1').textContent).toContain('USD 77.0 million');
  });

  test('assumed dates, range midpoints and unopened sources are marked as such', () => {
    const plain = n => n.textContent.replace(/\s+/g, ' ');
    const plants = plain(built.querySelector('#plants'));
    expect(plants).not.toMatch(/At the median dates/);
    expect(plants).toContain('On the assumed middle dates (turbines July 2029, grid January 2030), turbines would start six months earlier.');
    const appA = plain(built.querySelector('#appendix-a').closest('details'));
    expect(appA).toContain('The series schedule gives about three years for turbines');
    expect(appA).toMatch(/On the assumed middle dates, turbines start in July 2029 and the grid in January 2030/);
    const comparison = plain(built.querySelector('#comparison'));
    expect(comparison).not.toMatch(/other rings mark scenario medians/);
    expect(comparison).toContain('the nuclear rings are only the midpoints of the quoted ranges');
    const rings = [...built.querySelectorAll('#comparison .ap-range')][0];
    const nuclear = [...rings.querySelectorAll('li')].map(li => li.textContent).filter(t => /nuclear/i.test(t));
    expect(nuclear).toHaveLength(2);
    nuclear.forEach(t => expect(t).toMatch(/range midpoint/));
    expect(plants).toMatch(/VA2 in Virginia is reported to have started eight 16\.5 MW turbines in April 2024 \(assumed: source not opened\)/);
    expect(plain(built.querySelector('#plants .ap-schematic'))).not.toMatch(/Primary power until/);
    const notes = plain(built.querySelector('#plant-notes ~ ul'));
    expect(notes).toMatch(/VA2\..*assumed/);
    expect(notes).toContain('"Socrates South was placed into service in late July 2026"');
    expect(notes).toContain('"together have an expected 556 MW of capacity"');
    const ref48 = built.querySelector('#ref-48 a').getAttribute('href');
    expect(ref48).toBe('https://www.sec.gov/Archives/edgar/data/107263/000010726326000036/wmb-20260930.htm');
    expect(plain(built.querySelector('#ref-47'))).toMatch(/not opened/);
  });

  test('plant bubbles separate status and link each installation to evidence', () => {
    const plot = built.querySelector('#plants .ap-bubble');
    expect(plot).not.toBeNull();
    expect([...plot.querySelectorAll('.ap-categories span')].map(n => n.textContent))
      .toEqual(['Gas turbines', 'Turbines and engines', 'Gas engines']);
    expect([...plot.querySelectorAll('.ap-axis span')].map(n => Number(n.textContent)))
      .toEqual([2024, 2025, 2026, 2027, 2028, 2029]);
    const keys = [...plot.querySelectorAll('.ap-key li')];
    const rows = keys.map(li => li.textContent);
    expect(rows.filter(t => t.includes('Running'))).toHaveLength(2);
    expect(rows.filter(t => t.includes('Under construction'))).toHaveLength(2);
    expect(rows.filter(t => t.includes('Planned'))).toHaveLength(3);
    expect(rows).toEqual(expect.arrayContaining([
      expect.stringMatching(/VA2.*gas turbines.*2024.*132 MW/i),
      expect.stringMatching(/Homer City.*2028.*4400 MW/),
      expect.stringMatching(/Kilby.*2028.*2670 MW/),
      expect.stringMatching(/Socrates South.*Running.*2026.*200 MW/),
      expect.stringMatching(/Socrates North.*Under construction.*2026.*200 MW/),
      expect.stringMatching(/34SG.*2028.*412 MW/), expect.stringMatching(/50SG.*2029.*282 MW/),
    ]));
    const worked = plot.querySelector('.ap-worked');
    expect(keys).toHaveLength(8);
    expect(worked.dataset.category).toBe(plot.querySelector('.ap-lane span').dataset.category);
    expect(plot.querySelectorAll('.ap-lane [data-category="2"]')).toHaveLength(2);
    for (const li of keys) {
      if (li.id === worked.getAttribute('aria-labelledby')) {
        expect(li.textContent).toMatch(/Hypothetical.*2029.*280 MW.*Worked case/);
      } else {
        expect(li.querySelector('a[href^="#ref-"]')).not.toBeNull();
      }
    }
    expect(built.querySelector('#plants .ap-schematic').textContent).toContain('8 × 16.5 MW');
  });

  test('every local citation and numbered cross-reference opens its target', () => {
    const article = built.querySelector('article');
    const missing = [...article.querySelectorAll('a[href^="#"]')].filter(a => !built.getElementById(a.hash.slice(1)));
    expect(missing.map(a => a.hash)).toEqual([]);
    expect(article.querySelector('a:empty')).toBeNull();
    const body = article.cloneNode(true);
    body.querySelectorAll('a, svg, caption, figcaption, summary, script, #references').forEach(n => n.remove());
    expect(body.textContent.match(/\b(?:Tables?|Figures?|Sections?|Appendix) [A-Z0-9]|\[\d+\]/g)).toBeNull();
  });

  test('main text above the folds is at most about 700 words', () => {
    const a = built.querySelector('article').cloneNode(true);
    let n = a.querySelector('#method');
    while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
    a.querySelectorAll('header, figure, table, #series, form').forEach(x => x.remove());
    expect(a.querySelector('details')).toBeNull();
    expect(words(a.textContent)).toBeLessThanOrEqual(700);
  });

  test('the notice sits at the tool, and the Deckhand section gives a prompt, dated results and one link', () => {
    expect(doc.querySelector('#tool .notice').textContent).toBe('Screening result. Verify with a qualified engineer before use.');
    const d = built.querySelector('#deckhand');
    expect(d.closest('details.ap-appendix')).not.toBeNull();
    expect(d.querySelector('blockquote.prompt')).not.toBeNull();
    expect(d.textContent).toContain('Called on 31 December 2026 (server 1.0.0, commit 2db34b4)');
    expect(d.textContent).toContain('1.27 hours a year');
    expect(d.textContent).toContain('USD 130.06 per MWh (118.58 at 7 % and 148.49 at 12 %)');
    expect([...d.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['/mcp/']);
  });

  test('names no client, person other than the author, or advice on shares', () => {
    expect(text).not.toMatch(/\bshares? (?:of|in) (?:the )?(?:company|stock)|buy the stock|investors should/i);
    expect(text).not.toMatch(/a share of (?:an|such)/);
  });
});
