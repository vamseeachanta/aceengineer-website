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
  test('lists six parts and marks this one', () => {
    const box = html.slice(html.indexOf('aria-label="Series map"'), html.indexOf('</aside>'));
    expect((box.match(/<li>/g) || []).length).toBe(6);
    expect(box).toContain('You are here.');
    expect(box).toMatch(/economics, strategy, engineering and solution selection/);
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
