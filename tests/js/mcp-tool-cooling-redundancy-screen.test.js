/**
 * cooling_redundancy_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms themselves, as in tests/thermal/test_cooling_redundancy_8044.py of digitalmodel:
 * unit availability A = MTBF / (MTBF + MTTR); k-out-of-n A_s = sum C(n, i) A^i (1 - A)^(n - i) (Rausand, System
 * Reliability Theory, Chapter 4 slides, slide 12); 2N A_s = 1 - (1 - A^N)^2; repairable koon failure frequency
 * C(n, k) A^k (1 - A)^(n - k) k / MTBF. Each expected value below is written by hand from those forms, not read from
 * the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  it_load_kw: 2000,
  subsystems: [{ name: 'chillers', unit_capacity_kw: 1000, configuration: 'N+1', mtbf_h: 990, mttr_h: 10 }],
  header: 'looped',
};
const A = 0.99; // 990 / (990 + 10)

describe('cooling_redundancy_screen', () => {
  const tool = TOOLS.find(t => t.name === 'cooling_redundancy_screen');
  const { call } = server();
  const run = args => call('cooling_redundancy_screen', args);
  const ok = args => run(args).structuredContent;
  const sub = (changes, extra = {}) => ({ ...CASE, ...extra, subsystems: [{ ...CASE.subsystems[0], ...changes }] });

  test('the tool is listed, ports the digitalmodel screen and its example is the 2 MW N+1 plant', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.cooling_redundancy.cooling_redundancy_screen']);
  });

  test('N+1 on N = 2 is 2-of-3: A_s = 3A^2 - 2A^3 = 0.999702, 2.61048 h per year down', () => {
    const r = ok(CASE).result.subsystems[0];
    expect([r.units_installed, r.units_required, r.trains]).toEqual([3, 2, 1]);
    expect(r.unit_availability).toBeCloseTo(A, 15);
    expect(r.availability).toBeCloseTo(3 * A ** 2 - 2 * A ** 3, 14);
    expect(r.availability).toBeCloseTo(0.999702, 12);
    expect(r.downtime_h_per_yr).toBeCloseTo(0.000298 * 8760, 8);
    // C(3, 2) A^2 (1 - A) 2 / 990 h x 8760 h = 0.520344 failures per year.
    expect(r.failures_per_yr).toBeCloseTo(3 * 0.9801 * 0.01 * 2 / 990 * 8760, 10);
    expect([r.installed_capacity_kw, r.spare_capacity_kw, r.concurrently_maintainable]).toEqual([3000, 1000, true]);
  });

  test('the comparison: N = A^2, N+2 is 2-of-4, 2N = 1 - (1 - A^2)^2', () => {
    const [n, n1, n2, twoN] = ok(CASE).result.subsystems[0].comparison;
    expect(n.availability).toBeCloseTo(0.9801, 14);
    expect(n.concurrently_maintainable).toBe(false);
    expect(n1.availability).toBeCloseTo(0.999702, 12);
    // 2-of-4: 1 - P(0 up) - P(1 up) = 1 - 1e-8 - 4 x 0.99 x 1e-6 = 0.99999603.
    expect(n2.availability).toBeCloseTo(1 - 1e-8 - 4 * 0.99e-6, 13);
    expect(twoN.availability).toBeCloseTo(1 - (1 - 0.9801) ** 2, 14);
    expect(twoN.availability).toBeCloseTo(0.99960399, 12);
    expect([twoN.units_installed, twoN.trains, twoN.spare_capacity_kw, twoN.failures_per_yr]).toEqual([4, 2, 0, null]);
  });

  test('the plant is the product of subsystems and header; a looped header is two paths', () => {
    const r = ok({ ...CASE, header_mtbf_h: 9990, header_mttr_h: 10 }).result;
    const aH = 1 - (1 - 0.999) ** 2;
    expect(r.header_availability).toBeCloseTo(aH, 15);
    expect(r.availability).toBeCloseTo(0.999702 * aH, 12);
    expect(r.concurrently_maintainable).toBe(true);
    const single = ok({ ...CASE, header: 'single', header_mtbf_h: 9990, header_mttr_h: 10 }).result;
    expect(single.header_availability).toBeCloseTo(0.999, 15);
    expect(single.concurrently_maintainable).toBe(false);
    expect(single.single_points_of_failure).toContain('header: single distribution header (no alternate path)');
  });

  test('k_of_n: 5-of-6 of a load that needs 5, and k defaults to N', () => {
    const five = ok(sub({ configuration: 'k_of_n', n_units: 6, k_units: 5 }, { it_load_kw: 5000 })).result.subsystems[0];
    // 1 - P(<= 4 up) = A^6 + 6 A^5 (1 - A).
    expect(five.availability).toBeCloseTo(A ** 6 + 6 * A ** 5 * 0.01, 14);
    expect(five.configuration).toBe('5-of-6');
    const dflt = ok(sub({ configuration: 'k_of_n', n_units: 4 })).result.subsystems[0];
    expect([dflt.configuration, dflt.units_required, dflt.units_installed]).toEqual(['N-of-4', 2, 4]);
  });

  test('without MTBF and MTTR availability is not established and the gap reaches the caller', () => {
    const out = ok(sub({ mtbf_h: undefined, mttr_h: undefined, configuration: 'N' }));
    const r = out.result;
    expect([r.availability, r.downtime_h_per_yr, r.subsystems[0].availability]).toEqual([null, null, null]);
    expect(r.single_points_of_failure).toContain('chillers: no redundant unit (configuration N)');
    expect(out.warnings.join(' ')).toMatch(/availability not established; MTBF and MTTR not given/);
    expect(out.warnings.join(' ')).toMatch(/a unit cannot be taken out for maintenance/);
    expect(out.warnings.join(' ')).toMatch(/common-cause failures/);
  });

  test('a capacity that just covers the load does not add a unit (ceil with 1e-12)', () => {
    const r = ok(sub({ unit_capacity_kw: 1000.0000000001 }, { it_load_kw: 2000.0000000002 })).result.subsystems[0];
    expect(r.units_required).toBe(2);
  });

  // TM 5-698-5 (22 July 2006), appendix B, page B-4, Item H10-200: MTBF 190872.1 h, MTTR 14.52 h, printed
  // inherent availability 0.999923928. The comparator is the printed availability, not the tool's quotient; the printed
  // MTBF and MTTR are rounded, so the quotient agrees to 1e-7 (as in digitalmodel tests/thermal/test_cooling_reliability_data_8044.py).
  test('failure_data_item H10-200 takes MTBF and MTTR from TM 5-698-5 appendix B and names the row', () => {
    const out = ok(sub({ mtbf_h: undefined, mttr_h: undefined, failure_data_item: 'H10-200' }));
    const r = out.result.subsystems[0];
    expect(Math.abs(r.unit_availability - 0.999923928)).toBeLessThan(1e-7);
    const a = 190872.1 / (190872.1 + 14.52);
    expect(r.availability).toBeCloseTo(3 * a ** 2 - 2 * a ** 3, 14);
    expect(r.failure_data).toEqual({
      item: 'H10-200', name: 'chiller, centrifugal', mtbf_h: 190872.1, mttr_h: 14.52,
      locator: 'TM 5-698-5 (22 July 2006), appendix B, page B-4, Item H10-200',
    });
    expect(out.method.references.join(' ')).toMatch(/TM 5-698-5/);
    expect(out.method.citations.map(c => c.code_id)).toContain('US Army TM 5-698-5');
    expect(ok(CASE).method.citations.map(c => c.code_id)).not.toContain('US Army TM 5-698-5');
    expect(out.warnings.join(' ')).toMatch(/H10-200: TM 5-698-5 category average/);
  });

  test('the five held items match the printed availability of each row', () => {
    const printed = { 'H10-000': 0.999829779, 'H10-200': 0.999923928, 'H14-000': 0.999702865, 'H26-000': 0.999994889, 'H26-100': 0.999995523 };
    const items = tool.inputSchema.properties.subsystems.items.properties.failure_data_item.enum;
    expect(items).toEqual(Object.keys(printed));
    for (const [item, ai] of Object.entries(printed)) {
      const r = ok(sub({ mtbf_h: undefined, mttr_h: undefined, failure_data_item: item })).result.subsystems[0];
      expect(Math.abs(r.unit_availability - ai)).toBeLessThan(1e-7);
    }
  });

  test('a failure_data_item with mtbf_h or mttr_h is refused', () => {
    const res = run(sub({ failure_data_item: 'H26-100' }));
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/subsystems\.0: give failure_data_item or mtbf_h and mttr_h, not both/);
  });
});
