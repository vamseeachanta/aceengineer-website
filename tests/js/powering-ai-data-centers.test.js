/**
 * Worked numbers in the powering AI data centers article.
 *
 * The comparator is EIA, Assumptions to the Annual Energy Outlook 2026,
 * Electricity Market Module, Table 3 (2025 dollars), and the inputs the
 * article states: 1 GW IT at a PUE of 1.2, 80 % average use, 20-year life,
 * cost of capital 7, 9 and 12 % with delivered gas at USD 2.91, 4.00 and
 * 6.00 per MMBtu. Each check recomputes a figure and looks for it in the
 * source page, so a changed input without a changed figure fails here.
 *
 * @jest-environment node
 */

const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, '..', '..', 'content', 'blog',
  'powering-ai-data-centers-grid-gas-turbines-nuclear.html');
const html = fs.readFileSync(PAGE, 'utf8');

// EIA AEO2026 EMM Table 3.
const CC = { fom: 16.23, vom: 3.49 };                       // single shaft
const AERO = { fom: 9.99, vom: 5.97, heatRate: 9447 };      // aeroderivative

const PEAK_MW = 1200;
const USE = 0.8;
const MWH_PER_YEAR = PEAK_MW * USE * 8760;                  // about 8.4 TWh

const crf = (r, n) => (r * (1 + r) ** n) / ((1 + r) ** n - 1);

// USD per MWh for an own plant sized at peak times (1 + spare).
function lcoe({ capex, fom, vom, heatRate, gas, rate, spare = 0.25, life = 20 }) {
  const kw = PEAK_MW * 1000 * (1 + spare);
  const fixed = (capex * crf(rate, life) + fom) * kw;
  return fixed / MWH_PER_YEAR + (heatRate * gas) / 1000 + vom;
}

// Fixed cost a year, USD billion, for the 1.5 GW plant.
const fixedPerYear = (capex, rate) => ((capex * crf(rate, 20) + AERO.fom) * 1.5e6) / 1e9;

describe('own combined cycle plant', () => {
  test('central case is USD 89.1 per MWh, as in Figure 3', () => {
    const v = lcoe({ capex: 2800, ...CC, heatRate: 7000, gas: 4.0, rate: 0.09 });
    expect(v).toBeCloseTo(89.1, 1);
    expect(html).toContain('Central 89.1');
  });
});

describe('option C, aeroderivatives', () => {
  const at = (capex, rate, gas) => Math.round(lcoe({ capex, ...AERO, gas, rate }));

  test('central values are USD 90 and 111 per MWh at USD 2,275 and 3,370 per kW', () => {
    expect([at(2275, 0.09, 4.0), at(3370, 0.09, 4.0)]).toEqual([90, 111]);
  });

  test('low and high band is USD 74 to 145 per MWh', () => {
    expect(at(2275, 0.07, 2.91)).toBe(74);
    expect(at(3370, 0.12, 6.0)).toBe(145);
    expect(html).toContain('<td>90 to 111 (74 to 145)</td>');
  });
});

describe('bridge plant after the grid arrives', () => {
  test('fixed cost is USD 0.39 to 0.57 billion a year, 46 to 68 per MWh', () => {
    const lo = fixedPerYear(2275, 0.09);
    const hi = fixedPerYear(3370, 0.09);
    expect(lo.toFixed(2)).toBe('0.39');
    expect(hi.toFixed(2)).toBe('0.57');
    expect(Math.round((lo * 1e9) / MWH_PER_YEAR)).toBe(46);
    expect(Math.round((hi * 1e9) / MWH_PER_YEAR)).toBe(68);
    expect(html).toContain('USD 0.39 to 0.57 billion a year');
    expect(html).toContain('about USD 46 to 68 per MWh');
  });

  test('running cost while bridging is USD 33 to 63 per MWh', () => {
    const run = gas => Math.round((AERO.heatRate * gas) / 1000 + AERO.vom);
    expect([run(2.91), run(6.0)]).toEqual([33, 63]);
    expect(html).toContain('fuel and running cost is USD 33 to 63 per MWh');
  });

  test('schedule gain: bridge in 2029 to 2030 against a grid date', () => {
    const gain = gridYear => [gridYear - 2030, gridYear - 2029];
    expect(gain(2030)).toEqual([0, 1]);   // three-year grid date
    expect(gain(2031)).toEqual([1, 2]);   // four years or more
    expect(html).toContain('A three-year grid date (2030) leaves a gain of zero to one year');
  });
});

describe('firm capacity with two units out', () => {
  const installed = spare => PEAK_MW * (1 + spare);
  const firm = (spare, unitMw) => installed(spare) - 2 * unitMw;

  test('aeroderivatives of 35 to 50 MW cover the peak at 10 and 25 % spare', () => {
    for (const unit of [35, 50]) {
      expect(firm(0.25, unit)).toBeGreaterThanOrEqual(1400);
      expect(firm(0.10, unit)).toBeGreaterThanOrEqual(PEAK_MW);
    }
  });

  test('combined cycle blocks must be 150 MW or less at 25 % spare', () => {
    expect(firm(0.25, 150)).toBeGreaterThanOrEqual(PEAK_MW);
    expect(firm(0.25, 151)).toBeLessThan(PEAK_MW);
    expect(firm(0.25, 627)).toBeLessThan(PEAK_MW);
  });
});

describe('selection and strategy (Section 11)', () => {
  test('a year of waiting per 100 MW of IT is about USD 0.45 billion against a 0.08 billion power bill', () => {
    const wait = 45e9 * 0.10 * (100 / 1000);
    const bill = (100 * 1.2 * USE * 8760 * 90) / 1e9;
    expect(wait / 1e9).toBeCloseTo(0.45, 2);
    expect(bill.toFixed(2)).toBe('0.08');
    expect(html).toContain('about USD 0.45 billion for each 100 MW of IT load');
  });

  test('150 MW of fuel cells at EIA cost is about USD 1.2 billion', () => {
    expect(Math.round((150e3 * 8287) / 1e8) / 10).toBe(1.2);
    expect(html).toContain('150 MW of fuel cells is about USD 1.2 billion');
  });

  test('Waterford 5 cost growth is 63 %', () => {
    expect(Math.round((1.755 / 1.079 - 1) * 100)).toBe(63);
    expect(html).toContain('Waterford 5 rose 63 %');
  });

  test('new LNG capacity of three terminals is 4.0 plus 0.7 Bcf/d', () => {
    expect(4.0 + 0.7).toBeCloseTo(4.7, 5);
    expect(html).toContain('New LNG capacity, three terminals: 4.7');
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

describe('sources and wording from the second review', () => {
  const crfOf = r => crf(r, 20);
  test('reference 102 points at the pinned campus table, not the closed pull request', () => {
    const ref = html.slice(html.indexOf('<li id="ref-102">'), html.indexOf('<li id="ref-103">'));
    expect(ref).not.toMatch(/pull\/2255/);
    expect(ref).toContain('worldenergydata/blob/80457d71a86012befc82439541c295a41e383835/data/modules/cost/curated/megaprojects_data_center_campuses.csv');
  });

  test('the USD 89 step separates spare units (84) from smaller blocks and heat rate', () => {
    const marketNoSpare = lcoe({ capex: 2700, ...CC, heatRate: 6226, gas: 4.0, rate: 0.09, spare: 0 });
    const spareOnly = lcoe({ capex: 2700, ...CC, heatRate: 6226, gas: 4.0, rate: 0.09 });
    expect(crfOf(0.09)).toBeCloseTo(0.10955, 5);
    expect(Math.round(marketNoSpare)).toBe(73);
    expect(Math.round(spareOnly)).toBe(84);
    expect(html).toContain('With 25 % spare units for an off-grid campus it is about USD 84.');
  });

  test('fuel cells cost about 2.0 times an aeroderivative and 3.4 times combined cycle at EIA cost', () => {
    expect(Math.round((161.5 / 80.7) * 10) / 10).toBe(2.0);
    expect(Math.round((161.5 / 47.7) * 10) / 10).toBe(3.4);
    expect(html).toContain('about twice as much per MWh as an aeroderivative plant, and about three and a half times');
    expect(html).not.toContain('two to three times as much per MWh');
  });

  test('grid-only CO2 is about 2.9 million t at the US eGRID average', () => {
    const t = (MWH_PER_YEAR * 767.2) / 2204.62 / 1e6;
    expect(t).toBeCloseTo(2.93, 2);
    expect(html).toContain('about 2.9 million t at the US average');
  });

  test('the gas plant figure of Part 2 is reconciled', () => {
    expect(Math.round(1.5 * 2800) / 1000).toBeCloseTo(4.2, 6);
    expect(Math.round(1.3 * 3300) / 1000).toBeCloseTo(4.29, 6);
    expect(html).toContain('Part 2 uses USD 4.3 billion, for a 1.3 GW plant at USD 3.3 million per MW');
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

describe('wording from the third review', () => {
  const GRID_T = (MWH_PER_YEAR * 767.2) / 2204.62 / 1e6;         // eGRID US average, Mt
  const AERO_T = (AERO.heatRate * 53.06 * MWH_PER_YEAR) / 1e12;  // Btu/kWh x kg/MMBtu, Mt

  test('aeroderivatives emit about 44 % more CO2 than the average grid', () => {
    expect(AERO_T).toBeCloseTo(4.22, 2);
    expect(Math.round((AERO_T / GRID_T - 1) * 100)).toBe(44);
    expect(html).toContain('on aeroderivatives, the recommended bridge, it emits about 44 % more');
    expect(html).not.toContain('A campus on its own gas emits about as much as one on the average US grid.');
  });

  test('no Figure 3 input moves the annual bill by more than about USD 220 million', () => {
    // Figure 3 ends, USD per MWh, central 89.0956; IT use changes energy too.
    const energy = use => PEAK_MW * use * 8760;
    const central = 89.0956 * MWH_PER_YEAR;
    const ends = [
      [62.7, USE], [112.5, USE],          // capital cost
      [108.3, 0.6], [82.7, 0.9],          // average IT use
      [81.5, USE], [103.1, USE],          // gas price
      [81.5, USE], [101.2, USE],          // cost of capital
      [82.2, USE], [100.6, USE],          // spare capacity
      [86.0, USE], [98.9, USE],           // heat rate
    ];
    const swing = ends.map(([v, u]) => Math.abs(v * energy(u) - central) / 1e6);
    expect(Math.round(Math.max(...swing))).toBe(222);
    expect(Math.min(...swing)).toBeGreaterThan(20);
    expect(html).toContain('Each changes the bill by up to about USD 220 million a year either way');
    expect(html).not.toContain('tens of millions of dollars a year');
  });

  test('transformer bar labels the 2024 range and the Q2 2025 average', () => {
    expect(Math.round((80 / 52.18) * 10) / 10).toBe(1.5);
    expect(Math.round(210 / 52.18)).toBe(4);
    expect(Math.round((128 / 52.18) * 10) / 10).toBe(2.5);
    expect(html).toContain('>range 2024, average Q2 2025</text>');
  });

  test('dated company figures and table labels match their sources', () => {
    expect(html).toContain('In February 2026, AEP reported 56 GW');
    expect(html).toContain('Southern Company had about 17 GW signed in July 2026');
    expect(html).not.toContain('<th scope="row">After 2030</th>');
    expect(html).toContain('all rows but Narvik are also in');
  });
});
