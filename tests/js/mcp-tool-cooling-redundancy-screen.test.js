/**
 * cooling_redundancy_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms themselves, as in tests/thermal/test_cooling_redundancy_8044.py of digitalmodel:
 * unit availability A = MTBF / (MTBF + MTTR); k-out-of-n A_s = sum C(n, i) A^i (1 - A)^(n - i) (Rausand, System
 * Reliability Theory, Chapter 4 slides, slide 12); 2N A_s = 1 - (1 - A^N)^2; repairable koon failure frequency
 * C(n, k) A^k (1 - A)^(n - k) k / MTBF. Each expected value below is written by hand from those forms, not read from
 * the tool or the digitalmodel port.
 */
const fs = require('node:fs');
const path = require('node:path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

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
    const r = ok({ ...CASE, header_basis: 'per_path', header_mtbf_h: 9990, header_mttr_h: 10 }).result;
    const aH = 1 - (1 - 0.999) ** 2;
    expect(r.header_availability).toBeCloseTo(aH, 15);
    expect(r.availability).toBeCloseTo(0.999702 * aH, 12);
    expect(r.concurrently_maintainable).toBe(true);
    const single = ok({ ...CASE, header: 'single', header_mtbf_h: 9990, header_mttr_h: 10 }).result;
    expect(single.header_availability).toBeCloseTo(0.999, 15);
    expect(single.concurrently_maintainable).toBe(false);
    expect(single.single_points_of_failure).toContain('header: single distribution header (no alternate path)');
  });

  test('looped header refuses ambiguous or whole-header times before crediting redundancy', () => {
    const args = { ...CASE, it_load_kw: 1000, header_mtbf_h: 990, header_mttr_h: 10 };
    const refused = run(args);
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/per_path.*whole.header/i);
    expect(run({ ...args, header_basis: 'whole_header' }).isError).toBe(true);
    expect(run({ ...args, header: 'single', header_basis: 'per_path' }).isError).toBe(true);
    expect(run({ ...CASE, header_basis: 'per_path' }).isError).toBe(true);
    for (const field of ['header_mtbf_h', 'header_mttr_h']) {
      expect(tool.inputSchema.properties[field].description).toMatch(/per path.*looped/i);
    }
    const { result, warnings } = ok({ ...args, header_basis: 'per_path' });
    expect(result.header_availability).toBeCloseTo(0.9999, 12);
    expect(result.downtime_h_per_yr).toBeCloseTo(8760 * (1 - 0.9999 ** 2), 8);
    expect(warnings.join(' ')).toMatch(/per path.*whole.header/i);
  });

  test('overlapping series outages can give higher availability than the independent estimate', () => {
    const { result, warnings } = ok(sub({ configuration: 'N', mtbf_h: 980, mttr_h: 20 },
      { header: 'single', header_mtbf_h: 9990, header_mttr_h: 10 }));
    expect(result.availability).toBeCloseTo(0.98 ** 2 * 0.999, 12);
    expect((1 - 0.02 - 0.02 + 0.015) * 0.999).toBeGreaterThan(result.availability);
    expect(warnings.join(' ')).toMatch(/higher or lower/i);
    expect(warnings.join(' ')).not.toMatch(/true availability is lower/i);
  });

  test('small N+2 outage probabilities survive the comparison and series product', () => {
    const towers = { name: 'towers', unit_capacity_kw: 3000, configuration: 'N+2', mtbf_h: 1000000, mttr_h: 4 };
    const args = { it_load_kw: 9000, subsystems: [towers] };
    const r = ok(args).result;
    // Three or more of five down, q = 4 / 1000004. Use relative error at this scale.
    const down = 5.60629908593024e-12;
    expect(r.subsystems[0].downtime_h_per_yr / down).toBeCloseTo(1, 12);
    expect(r.subsystems[0].comparison[2].downtime_h_per_yr / down).toBeCloseTo(1, 12);
    expect(r.downtime_h_per_yr / down).toBeCloseTo(1, 12);
    const pair = ok({ ...args, subsystems: [towers, { ...towers, name: 'pumps' }],
      header: 'looped', header_basis: 'per_path', header_mtbf_h: 9999999.9, header_mttr_h: 0.1 }).result;
    const up = 1 - down / 8760;
    expect(pair.downtime_h_per_yr / (down + up * down + up ** 2 * 1e-16 * 8760)).toBeCloseTo(1, 12);
  });

  test('the report scopes availability and downtime to the equipment with data', () => {
    const report = extra => {
      const inputs = { ...CASE, header: 'single', ...extra };
      return answer({ tool: tool.name, inputs, result: ok(inputs).result });
    };
    expect(report({})).toMatch(/excluding the header.*0\.9997.*2\.61 h/i);
    const missing = { name: 'chillers', unit_capacity_kw: 1000, configuration: 'N' };
    expect(report({ subsystems: [missing] })).toMatch(/excluding the header.*not established/i);
    const included = report({ header_mtbf_h: 9990, header_mttr_h: 10 });
    expect(included).toMatch(/plant.*0\.9987.*11\.37 h/i);
    expect(included).not.toMatch(/excluding the header/i);
  });

  test('independence gives no universal upper bound for two required chillers', () => {
    const reply = ok(sub({ configuration: 'N' }, { header: 'single', header_mtbf_h: 9990, header_mttr_h: 10 }));
    expect(reply.result.availability).toBeCloseTo(0.9791199, 12);
    expect(reply.result.availability).toBeLessThan(0.99 * 0.999); // fully coincident outages
    const page = fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/cooling_redundancy_screen.md'), 'utf8');
    expect(page).not.toContain('the true availability is lower');
    expect(reply.warnings.join(' ')).toMatch(/can reduce availability.*direction of error/i);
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
});
