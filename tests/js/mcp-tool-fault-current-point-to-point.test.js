/**
 * fault_current_point_to_point: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms and the worked example of James Phillips, "Short-circuit calculations using
 * transformer and source impedance", IAEI Magazine, July/August 2018: 1500 kVA, 480Y/277 V, 5.75 % transformer on a
 * 13.2 kV primary with 6740 A utility short-circuit current gives FLA 1804 A, 154,097 kVA, %Z_source 0.97 %,
 * 26,845 A with the source and 31,374 A with an infinite bus (published from rounded intermediates, so 0.1 %).
 * As in tests/power/protection/test_fault_current_8056.py of digitalmodel. No expected value is read from the tool.
 */
const { readFileSync } = require('node:fs');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');
const { provisionalReview } = require('../../mcp-server/digest');
const { answer } = require('../../scripts/mcp/report-answer');
const { renderReport } = require('../../scripts/mcp-report');

const IAEI = { transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480, primary_volts_ll: 13200, primary_short_circuit_a: 6740 };
const FLA = 1500e3 / (Math.sqrt(3) * 480);
const KVA_SC = Math.sqrt(3) * 13200 * 6740 / 1000;
const Z_SRC = 100 * 1500 / KVA_SC;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

describe('fault_current_point_to_point', () => {
  const tool = TOOLS.find(t => t.name === 'fault_current_point_to_point');
  const { call } = server();
  const ok = args => call('fault_current_point_to_point', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the IAEI case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(IAEI);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.protection.fault_current.fault_current_point_to_point']);
  });

  test('IAEI July/August 2018: 1804 A, 154,097 kVA, 0.97 %, 26,845 A and 31,374 A', () => {
    const r = ok(IAEI).result;
    expect(rel(r.full_load_current_a, FLA)).toBeLessThan(1e-12);
    expect(Math.abs(r.full_load_current_a - 1804)).toBeLessThan(0.5);
    expect(rel(r.short_circuit_kva, KVA_SC)).toBeLessThan(1e-12);
    expect(Math.abs(r.short_circuit_kva - 154097)).toBeLessThan(1);
    expect(rel(r.source_percent_impedance, Z_SRC)).toBeLessThan(1e-12);
    expect(Math.abs(r.source_percent_impedance - 0.97)).toBeLessThan(0.005);
    expect(rel(r.total_percent_impedance, 5.75 + Z_SRC)).toBeLessThan(1e-12);
    expect(rel(r.fault_current_a, 100 * FLA / (5.75 + Z_SRC))).toBeLessThan(1e-12);
    expect(rel(r.fault_current_infinite_source_a, 100 * FLA / 5.75)).toBeLessThan(1e-12);
    expect(rel(r.fault_current_a, 26845)).toBeLessThan(1e-3);
    expect(rel(r.fault_current_infinite_source_a, 31374)).toBeLessThan(1e-3);
    expect(r.x_over_r).toBeNull();
    expect(r.rating_margin_a).toBeNull();
    expect(r.rating_satisfied).toBeNull();
  });

  test('without the utility current the bus value is the infinite-bus value', () => {
    const out = ok({ transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480 });
    expect(out.result.source_percent_impedance).toBeNull();
    expect(out.result.short_circuit_kva).toBeNull();
    expect(out.result.fault_current_a).toBe(out.result.fault_current_infinite_source_a);
    expect(out.warnings.join(' ')).toMatch(/source impedance not established/);
  });

  test('the rating check: margin = rating - fault current, by hand', () => {
    const fault = 100 * FLA / (5.75 + Z_SRC);
    const low = ok({ ...IAEI, equipment_rating_a: 25000 }).result;
    expect(Math.abs(low.rating_margin_a - (25000 - fault))).toBeLessThan(1e-9);
    expect(low.rating_satisfied).toBe(false);
    const high = ok({ ...IAEI, equipment_rating_a: 35000 }).result;
    expect(Math.abs(high.rating_margin_a - (35000 - fault))).toBeLessThan(1e-9);
    expect(high.rating_satisfied).toBe(true);
  });

  test('the method and worked example convert volts and amperes to and from kVA', () => {
    const page = readFileSync(`${ROOT}/docs/mcp/tools/${tool.name}.md`, 'utf8');
    for (const text of [ok(IAEI).method.description, page]) {
      expect(text).toContain('I_FL = 1000 kVA / (sqrt(3) V_LL)');
      expect(text).toContain('kVA_sc = sqrt(3) V_LL,primary I_SC,primary / 1000');
    }
  });

  test.each([
    [75, 2, 4160, 10000, 1.6, 1.2, 10, 10048.00],
    [150, 3, 480, 15000, 2.4, 1.8, 5, 10466.33],
  ])('%i kVA: a positive scalar margin cannot establish a pass with unknown source X/R', (kva, z, v, i, r, x, ratio, amps) => {
    const out = ok({ transformer_kva: kva, transformer_percent_z: z, secondary_volts_ll: 208,
      primary_volts_ll: v, primary_short_circuit_a: i, transformer_percent_r: r, transformer_percent_x: x,
      equipment_rating_a: 10000 });
    const sourceR = 100 * kva * 1000 / (Math.sqrt(3) * v * i * Math.hypot(1, ratio));
    const vector = 100 * kva * 1000 / (Math.sqrt(3) * 208 * Math.hypot(r + sourceR, x + ratio * sourceR));
    expect(vector).toBeCloseTo(amps, 2);
    expect(out.result.rating_margin_a).toBeGreaterThan(0);
    expect(out.result.rating_satisfied).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/actual current may be higher/);
    expect(out.method.description).toContain('transformer X/R');
    expect(answer(out)).toMatch(/indeterminate/);
  });

  test.each([
    [undefined, 'No limit checked', 'No equipment rating was given'],
    [25000, 'Limit exceeded', 'below the estimate'],
    [30000, 'No verdict given', 'indeterminate'],
    [35000, 'Within limit', 'covers the infinite-bus current'],
  ])('the report distinguishes a missing, failed, unresolved or adequate rating (%s A)', (rating, badge, detail) => {
    const html = renderReport(JSON.stringify(ok({ ...IAEI, equipment_rating_a: rating })));
    expect(html).toContain(`</svg>${badge}</p>`);
    expect(html.match(/<span class="lead">(.+?)<\/span>/)[1]).toContain(detail);
    if (rating !== undefined) expect(html).not.toContain('Margin</dt><dd>Not applicable');
  });

  // Complete reply from the server at cdf02368 (before #727), including its original review digest.
  const before = require('./fixtures/fault-current-saved-before-727.json');

  test('the saved 30 kA pass cannot establish coverage of the 31.38 kA infinite bus', () => {
    expect(before.result.rating_satisfied).toBe(true);
    const html = renderReport(JSON.stringify(before));
    expect(html.match(/<\/svg>([^<]+)<\/p>/)[1]).toBe('No verdict given');
    expect(html).toContain('Rating adequacy is indeterminate');
    expect(html).not.toMatch(/Within limit|Rating adequate|covers the infinite-bus current/);
    expect(html).toContain(before.review.digest);
    expect(answer(before)).toMatch(/indeterminate/);
    expect(before.result.rating_satisfied).toBe(true);
  });

  test.each([
    { transformer_kva: 75, transformer_percent_z: 2, primary_volts_ll: 4160, primary_short_circuit_a: 10000,
      transformer_percent_r: 1.6, transformer_percent_x: 1.2 },
    { transformer_kva: 150, transformer_percent_z: 4.3, transformer_percent_r: 1.6, transformer_percent_x: 3.8 },
  ])('a saved estimate-only pass must cover both transformer bounds ($transformer_kva kVA)', args => {
    const saved = ok({ ...args, secondary_volts_ll: 208, equipment_rating_a: 10000 });
    saved.result.rating_satisfied = true;
    saved.review = provisionalReview(saved);
    expect(answer(saved)).toMatch(/indeterminate/);
    expect(renderReport(JSON.stringify(saved))).toContain('</svg>No verdict given</p>');
  });

  test('saved replies refuse invalid numbers, incomplete pairs and missing current fields', () => {
    const valid = ok({ ...IAEI, transformer_percent_r: 1, transformer_percent_x: 5.66, equipment_rating_a: 35000 });
    for (const [part, fields] of [
      ['inputs', Object.keys(valid.inputs)],
      ['result', ['fault_current_a', 'fault_current_infinite_source_a', 'full_load_current_a']],
    ]) {
      for (const field of fields) {
        for (const value of [NaN, Infinity, true, false, null, '12 A', '2026-01-01', 'P1D', '1+2j', [], {}]) {
          const saved = { ...valid, [part]: { ...valid[part], [field]: value } };
          expect(() => answer(saved)).toThrow(/Input refused/);
        }
      }
    }
    for (const field of ['primary_volts_ll', 'transformer_percent_x']) {
      const inputs = { ...valid.inputs };
      delete inputs[field];
      expect(() => answer({ ...valid, inputs })).toThrow(/give both/);
    }
    const { fault_current_infinite_source_a, ...result } = valid.result;
    expect(() => answer({ ...valid, result })).toThrow(/fault_current_infinite_source_a/);
  });

  test('a split within 5% of entered impedance can reverse the rating check', () => {
    const args = { transformer_kva: 150, secondary_volts_ll: 208, transformer_percent_z: 4.3,
      transformer_percent_r: 1.6, transformer_percent_x: 3.8, equipment_rating_a: 10000 };
    const out = ok(args);
    expect(out.result.fault_current_a).toBeCloseTo(9682.75, 2);
    expect(100 * 150000 / (Math.sqrt(3) * 208 * Math.hypot(1.6, 3.8))).toBeCloseTo(10098.17, 2);
    expect(out.result.rating_satisfied).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/reconcile.*%Z.*%R.*%X/i);
    expect(answer(out)).toMatch(/indeterminate/);
    expect(ok({ ...args, equipment_rating_a: 10100 }).result.rating_satisfied).toBe(true);
  });

  test('the rating must cover the infinite-bus current within rounding (digitalmodel#7106 F14)', () => {
    const { fault_current_a: fault, fault_current_infinite_source_a: infinite } = ok(IAEI).result;
    expect(ok({ ...IAEI, equipment_rating_a: fault }).result.rating_satisfied).toBeNull();
    expect(ok({ ...IAEI, equipment_rating_a: infinite }).result.rating_satisfied).toBe(true);
    const bus = { transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480 };
    // One floating-point step below the computed current: equal to 1e-9 relative, so satisfied.
    const step = infinite - Math.pow(2, Math.floor(Math.log2(infinite)) - 52);
    const atRounding = ok({ ...bus, equipment_rating_a: step }).result;
    expect(atRounding.rating_margin_a).toBeLessThan(0);
    expect(atRounding.rating_satisfied).toBe(true);
    // 1e-6 relative below is beyond rounding and still fails.
    expect(ok({ ...IAEI, equipment_rating_a: fault * (1 - 1e-6) }).result.rating_satisfied).toBe(false);
  });

  test('X/R is reported only from the %R and %X split; a split far from %Z is flagged', () => {
    const r = ok({ ...IAEI, transformer_percent_r: 1, transformer_percent_x: 5.66 }).result;
    expect(r.x_over_r).toBeCloseTo(5.66, 14);
    const out = ok({ ...IAEI, transformer_percent_r: 1, transformer_percent_x: 3 });
    expect(out.warnings.join(' ')).toMatch(/\|Z\| = 3\.162 %, more than 5 % from the 5\.750 %/);
    expect(ok(IAEI).warnings.join(' ')).toMatch(/X\/R not established/);
  });

  test('half a pair is refused', () => {
    const a = call('fault_current_point_to_point', { ...IAEI, primary_short_circuit_a: undefined });
    expect(JSON.stringify(a)).toMatch(/give both primary_volts_ll and primary_short_circuit_a, or neither/);
    const b = call('fault_current_point_to_point', { ...IAEI, transformer_percent_r: 1 });
    expect(JSON.stringify(b)).toMatch(/give both transformer_percent_r and transformer_percent_x, or neither/);
  });
});
